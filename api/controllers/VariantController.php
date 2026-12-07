<?php

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../lib/Response.php';
require_once __DIR__ . '/../lib/Validator.php';
require_once __DIR__ . '/../lib/Router.php';
require_once __DIR__ . '/../lib/ProductMapper.php';
require_once __DIR__ . '/ProductController.php';

class VariantController
{
    public static function create(): void
    {
        $body = request_json();
        $variant = $body['variant'] ?? $body;
        if (!is_array($variant)) {
            Response::error('Invalid variant payload.', 400);
        }

        $variant['size'] = trim((string) ($variant['size'] ?? ''));
        $variant['productHandle'] = trim((string) ($variant['productHandle'] ?? ''));

        $errors = Validator::requireFields($variant, ['productHandle', 'size', 'price']);
        if ($err = Validator::positiveNumber($variant['price'] ?? null, 'price')) {
            $errors['price'] = $err;
        }
        if (isset($variant['compareAt']) && $variant['compareAt'] !== '' && $variant['compareAt'] !== null) {
            if ($err = Validator::positiveNumber($variant['compareAt'], 'compareAt')) {
                $errors['compareAt'] = $err;
            }
        }
        if ($err = Validator::integer($variant['stock'] ?? 0, 'stock')) {
            $errors['stock'] = $err;
        } elseif ((int) ($variant['stock'] ?? 0) < 0) {
            $errors['stock'] = 'Stock cannot be negative.';
        }
        if ($errors) {
            Response::validation($errors);
        }

        $pdo = db();
        $check = $pdo->prepare('SELECT * FROM products WHERE handle = ? AND deleted_at IS NULL LIMIT 1');
        $check->execute([$variant['productHandle']]);
        $prodRow = $check->fetch();
        if (!$prodRow) {
            Response::validation(['productHandle' => 'Product not found.']);
        }

        $dupSize = $pdo->prepare(
            'SELECT id FROM variants WHERE product_handle = ? AND LOWER(TRIM(size)) = LOWER(TRIM(?)) AND deleted_at IS NULL LIMIT 1'
        );
        $dupSize->execute([$variant['productHandle'], $variant['size']]);
        if ($dupSize->fetch()) {
            Response::validation(['size' => 'A variant with this size already exists for this product.']);
        }

        $id = ProductController::generateVariantId($pdo, $variant['productHandle'], $variant['size']);

        $sku = trim((string) ($variant['sku'] ?? ''));
        if ($sku === '') {
            $sku = ProductController::defaultVariantSku(
                ['sku' => $prodRow['sku'] ?? ''],
                $variant['productHandle'],
                $variant['size']
            );
        }

        $compareAt = isset($variant['compareAt']) && $variant['compareAt'] !== '' && $variant['compareAt'] !== null
            ? (int) $variant['compareAt']
            : null;
        $color = trim((string) ($variant['color'] ?? '—')) ?: '—';

        try {
            $stmt = $pdo->prepare(
                'INSERT INTO variants (id, product_handle, size, color, sku, price, compare_at, stock, low_stock_at)
                 VALUES (?,?,?,?,?,?,?,?,?)'
            );
            $stmt->execute([
                $id,
                $variant['productHandle'],
                $variant['size'],
                $color,
                $sku,
                (int) $variant['price'],
                $compareAt,
                max(0, (int) ($variant['stock'] ?? 0)),
                max(0, (int) ($variant['lowStockAt'] ?? 8)),
            ]);
            ProductController::syncProductSizesInPayload($pdo, $variant['productHandle']);
        } catch (PDOException $e) {
            if ((int) $e->getCode() === 23000) {
                Response::validation(['id' => 'A variant with this id already exists.']);
            }
            throw $e;
        }

        $row = $pdo->prepare('SELECT * FROM variants WHERE id = ?');
        $row->execute([$id]);
        Response::ok(['variant' => ProductMapper::rowToVariant($row->fetch())], 'Variant created successfully.', 201);
    }

    public static function update(array $params = []): void
    {
        $body = request_json();
        $id = trim((string) ($params['id'] ?? $body['id'] ?? ''));
        if ($id === '') {
            Response::validation(['id' => 'Variant ID is required.']);
        }

        $patch = $body['patch'] ?? $body;
        if (!is_array($patch)) {
            Response::error('Invalid variant patch.', 400);
        }

        $pdo = db();
        $stmt = $pdo->prepare('SELECT * FROM variants WHERE id = ? AND deleted_at IS NULL LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error('Variant not found.', 404);
        }

        $expectedHandle = trim((string) ($body['productHandle'] ?? $patch['productHandle'] ?? ''));
        if ($expectedHandle !== '' && $expectedHandle !== $row['product_handle']) {
            Response::validation(['productHandle' => 'Variant does not belong to this product.']);
        }

        $errors = [];
        if (array_key_exists('size', $patch) && trim((string) $patch['size']) === '') {
            $errors['size'] = 'Size is required.';
        }
        if (array_key_exists('sku', $patch) && trim((string) $patch['sku']) === '') {
            $errors['sku'] = 'SKU is required.';
        }
        if (array_key_exists('price', $patch)) {
            if ($err = Validator::positiveNumber($patch['price'], 'price')) {
                $errors['price'] = $err;
            }
        }
        if (array_key_exists('compareAt', $patch) && $patch['compareAt'] !== null && $patch['compareAt'] !== '') {
            if ($err = Validator::positiveNumber($patch['compareAt'], 'compareAt')) {
                $errors['compareAt'] = $err;
            }
        }
        if (array_key_exists('stock', $patch)) {
            if ($err = Validator::integer($patch['stock'], 'stock')) {
                $errors['stock'] = $err;
            } elseif ((int) $patch['stock'] < 0) {
                $errors['stock'] = 'Stock cannot be negative.';
            }
        }
        if (array_key_exists('lowStockAt', $patch)) {
            if ($err = Validator::integer($patch['lowStockAt'], 'lowStockAt')) {
                $errors['lowStockAt'] = $err;
            } elseif ((int) $patch['lowStockAt'] < 0) {
                $errors['lowStockAt'] = 'Low stock threshold cannot be negative.';
            }
        }
        if ($errors) {
            Response::validation($errors);
        }

        $map = [
            'size' => 'size',
            'color' => 'color',
            'sku' => 'sku',
            'price' => 'price',
            'compareAt' => 'compare_at',
            'stock' => 'stock',
            'lowStockAt' => 'low_stock_at',
        ];
        $fields = [];
        $values = [];
        $sizeChanged = false;
        foreach ($map as $js => $col) {
            if (array_key_exists($js, $patch)) {
                $val = $patch[$js];
                if ($js === 'size' || $js === 'sku') {
                    $val = trim((string) $val);
                    if ($js === 'size' && $val !== $row['size']) {
                        $sizeChanged = true;
                    }
                } elseif ($js === 'color') {
                    $val = trim((string) ($val ?? '—')) ?: '—';
                } elseif ($js === 'price' || $js === 'stock' || $js === 'lowStockAt') {
                    $val = (int) $val;
                } elseif ($js === 'compareAt') {
                    $val = ($val === null || $val === '') ? null : (int) $val;
                }
                $fields[] = "$col = ?";
                $values[] = $val;
            }
        }
        if (!$fields) {
            Response::validation(['size' => 'Nothing to update.']);
        }
        $values[] = $id;
        $pdo->prepare('UPDATE variants SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($values);

        if ($sizeChanged) {
            ProductController::syncProductSizesInPayload($pdo, $row['product_handle']);
        }

        $fresh = $pdo->prepare('SELECT * FROM variants WHERE id = ?');
        $fresh->execute([$id]);
        Response::ok(['variant' => ProductMapper::rowToVariant($fresh->fetch())], 'Variant updated successfully.');
    }

    public static function delete(array $params = []): void
    {
        $body = request_json();
        $id = trim((string) ($params['id'] ?? $body['id'] ?? ''));
        if ($id === '') {
            Response::validation(['id' => 'Variant ID is required.']);
        }

        $pdo = db();
        $find = $pdo->prepare('SELECT * FROM variants WHERE id = ? AND deleted_at IS NULL LIMIT 1');
        $find->execute([$id]);
        $row = $find->fetch();
        if (!$row) {
            Response::error('Variant not found.', 404);
        }

        $expectedHandle = trim((string) ($body['productHandle'] ?? ''));
        if ($expectedHandle !== '' && $expectedHandle !== $row['product_handle']) {
            Response::validation(['productHandle' => 'Variant does not belong to this product.']);
        }

        $stmt = $pdo->prepare('UPDATE variants SET deleted_at = NOW() WHERE id = ?');
        $stmt->execute([$id]);
        ProductController::syncProductSizesInPayload($pdo, $row['product_handle']);

        Response::ok(['id' => $id, 'productHandle' => $row['product_handle']], 'Variant archived successfully.');
    }

    public static function restore(array $params = []): void
    {
        $body = request_json();
        $id = trim((string) ($params['id'] ?? $body['id'] ?? ''));
        if ($id === '') {
            Response::validation(['id' => 'Variant ID is required.']);
        }

        $pdo = db();
        $find = $pdo->prepare('SELECT * FROM variants WHERE id = ? LIMIT 1');
        $find->execute([$id]);
        $row = $find->fetch();
        if (!$row) {
            Response::error('Variant not found.', 404);
        }

        $pdo->prepare('UPDATE variants SET deleted_at = NULL WHERE id = ?')->execute([$id]);
        ProductController::syncProductSizesInPayload($pdo, $row['product_handle']);

        $fresh = $pdo->prepare('SELECT * FROM variants WHERE id = ?');
        $fresh->execute([$id]);
        Response::ok(['variant' => ProductMapper::rowToVariant($fresh->fetch())], 'Variant restored successfully.');
    }
}

class StockController
{
    public static function adjust(): void
    {
        $body = request_json();
        $errors = Validator::requireFields($body, ['id', 'delta']);
        if ($err = Validator::integer($body['delta'] ?? null, 'delta')) {
            $errors['delta'] = $err;
        }
        if ($errors) {
            Response::validation($errors);
        }

        $stmt = db()->prepare('SELECT * FROM variants WHERE id = ? AND deleted_at IS NULL LIMIT 1');
        $stmt->execute([$body['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error('Variant not found.', 404);
        }

        $stock = max(0, (int) $row['stock'] + (int) $body['delta']);
        db()->prepare('UPDATE variants SET stock = ? WHERE id = ?')->execute([$stock, $body['id']]);

        $fresh = db()->prepare('SELECT * FROM variants WHERE id = ?');
        $fresh->execute([$body['id']]);
        Response::ok(['variant' => ProductMapper::rowToVariant($fresh->fetch())], 'Stock updated successfully.');
    }

    public static function set(): void
    {
        $body = request_json();
        $errors = Validator::requireFields($body, ['id', 'stock']);
        if ($err = Validator::integer($body['stock'] ?? null, 'stock')) {
            $errors['stock'] = $err;
        }
        if (($body['stock'] ?? 0) < 0) {
            $errors['stock'] = 'Stock cannot be negative.';
        }
        if ($errors) {
            Response::validation($errors);
        }

        $stmt = db()->prepare('SELECT * FROM variants WHERE id = ? AND deleted_at IS NULL LIMIT 1');
        $stmt->execute([$body['id']]);
        if (!$stmt->fetch()) {
            Response::error('Variant not found.', 404);
        }

        db()->prepare('UPDATE variants SET stock = ? WHERE id = ?')->execute([(int) $body['stock'], $body['id']]);
        $fresh = db()->prepare('SELECT * FROM variants WHERE id = ?');
        $fresh->execute([$body['id']]);
        Response::ok(['variant' => ProductMapper::rowToVariant($fresh->fetch())], 'Stock updated successfully.');
    }

    public static function index(): void
    {
        $includeDeleted = !empty($_GET['include_deleted']);
        $sql = 'SELECT * FROM variants ' . ($includeDeleted ? '' : 'WHERE deleted_at IS NULL ') . 'ORDER BY product_handle ASC, id ASC';
        $rows = db()->query($sql)->fetchAll();
        $variants = array_map([ProductMapper::class, 'rowToVariant'], $rows);
        Response::ok(['variants' => $variants]);
    }
}
