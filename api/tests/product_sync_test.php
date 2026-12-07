<?php

declare(strict_types=1);

require_once __DIR__ . '/../controllers/ProductController.php';
require_once __DIR__ . '/../lib/Router.php';

function expect(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$pdo = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$pdo->sqliteCreateFunction('NOW', static fn() => date('Y-m-d H:i:s'));
$pdo->exec('CREATE TABLE products (id INTEGER PRIMARY KEY, handle TEXT NOT NULL UNIQUE)');
$pdo->exec(
    'CREATE TABLE variants (
        id TEXT PRIMARY KEY,
        product_handle TEXT NOT NULL,
        size TEXT NOT NULL,
        color TEXT NOT NULL,
        sku TEXT NOT NULL,
        price INTEGER NOT NULL,
        compare_at INTEGER NULL,
        stock INTEGER NOT NULL,
        low_stock_at INTEGER NOT NULL,
        deleted_at TEXT NULL
    )'
);
$pdo->exec("INSERT INTO products (id, handle) VALUES (1, 'sample-product')");

$resolveHandle = new ReflectionMethod(ProductController::class, 'resolveUniqueHandle');
$resolveHandle->setAccessible(true);
expect(
    $resolveHandle->invoke(null, $pdo, 'Sample Product', 'Sample Product') === 'sample-product-2',
    'A duplicate product handle should receive a unique suffix.'
);
expect(
    $resolveHandle->invoke(null, $pdo, 'sample-product', 'Sample Product', 1) === 'sample-product',
    'An update should be able to keep its own handle.'
);

$insertVariant = $pdo->prepare(
    'INSERT INTO variants (id, product_handle, size, color, sku, price, compare_at, stock, low_stock_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
);
$insertVariant->execute(['twested::28', 'sample-product', '28', 'Navy', 'SKU-28', 50, 65, 6, 3]);

$syncVariants = new ReflectionMethod(ProductController::class, 'syncVariants');
$syncVariants->setAccessible(true);
$product = ['price' => 50, 'compareAt' => 65, 'sku' => 'SKU'];
$syncVariants->invoke(null, $pdo, 'sample-product', $product, [
    ['id' => 'twested::28', 'size' => '28', 'stock' => 9],
    ['id' => 'temporary::30', 'size' => '30', 'price' => 50, 'stock' => 3],
], false);

$rows = $pdo->query("SELECT * FROM variants WHERE deleted_at IS NULL ORDER BY size")->fetchAll();
expect(count($rows) === 2, 'A temporary ID should create one new variant, not block synchronization.');
expect($rows[0]['id'] === 'twested::28', 'An existing database ID should remain unchanged.');
expect($rows[0]['stock'] === 9, 'An explicitly changed stock value should be saved.');
expect($rows[0]['sku'] === 'SKU-28' && $rows[0]['compare_at'] === 65, 'Omitted fields should be preserved.');
$newId = $rows[1]['id'];

$syncVariants->invoke(null, $pdo, 'sample-product', $product, [
    ['id' => 'temporary::30', 'size' => '30', 'price' => 50, 'stock' => 4],
], false);
$activeCount = (int) $pdo->query("SELECT COUNT(*) FROM variants WHERE deleted_at IS NULL")->fetchColumn();
$newVariant = $pdo->query("SELECT * FROM variants WHERE id = " . $pdo->quote($newId))->fetch();
expect($activeCount === 1, 'Omitting an existing variant should archive it safely.');
expect($newVariant['deleted_at'] === null && $newVariant['stock'] === 4, 'Repeated sync should update the same size without duplicating it.');

$router = new Router();
$decodedId = null;
$router->put('/variants/{id}', static function (array $params) use (&$decodedId): void {
    $decodedId = $params['id'];
});
$router->dispatch('PUT', '/variants/twested%3A%3A28');
expect($decodedId === 'twested::28', 'Encoded colons in a variant ID should be decoded once by the router.');

echo "Product synchronization checks passed.\n";
