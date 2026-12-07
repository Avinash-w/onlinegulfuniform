<?php

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../lib/Response.php';
require_once __DIR__ . '/../lib/Validator.php';
require_once __DIR__ . '/../lib/Router.php';
require_once __DIR__ . '/../lib/ProductMapper.php';
require_once __DIR__ . '/../lib/ImageStore.php';

class ProductController
{
    private static function imagesFor(string $handle): array
    {
        $stmt = db()->prepare(
            'SELECT * FROM product_images WHERE product_handle = ? ORDER BY sort_order ASC, id ASC'
        );
        $stmt->execute([$handle]);
        return $stmt->fetchAll();
    }

    private static function variantsFor(string $handle): array
    {
        $stmt = db()->prepare(
            'SELECT * FROM variants WHERE product_handle = ? AND deleted_at IS NULL ORDER BY id ASC'
        );
        $stmt->execute([$handle]);
        return $stmt->fetchAll();
    }

    private static function findRow(string $handle, bool $includeDeleted = false): ?array
    {
        $sql = 'SELECT * FROM products WHERE handle = ?';
        if (!$includeDeleted) {
            $sql .= ' AND deleted_at IS NULL';
        }
        $sql .= ' LIMIT 1';
        $stmt = db()->prepare($sql);
        $stmt->execute([$handle]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    private static function handleExists(PDO $pdo, string $handle, ?int $excludeId = null): bool
    {
        if ($excludeId !== null) {
            $stmt = $pdo->prepare('SELECT id FROM products WHERE handle = ? AND id != ? LIMIT 1');
            $stmt->execute([$handle, $excludeId]);
        } else {
            $stmt = $pdo->prepare('SELECT id FROM products WHERE handle = ? LIMIT 1');
            $stmt->execute([$handle]);
        }
        return (bool) $stmt->fetch();
    }

    private static function resolveUniqueHandle(
        PDO $pdo,
        string $requestedHandle,
        string $fallbackTitle,
        ?int $excludeId = null
    ): string {
        $source = trim($requestedHandle) !== '' ? $requestedHandle : $fallbackTitle;
        $base = Validator::slugify($source, 140);
        if ($base === '') {
            $base = 'product';
        }

        $candidate = $base;
        $suffix = 2;
        while (self::handleExists($pdo, $candidate, $excludeId)) {
            $suffixStr = '-' . $suffix;
            $maxBaseLen = max(1, 155 - strlen($suffixStr));
            $candidate = rtrim(substr($base, 0, $maxBaseLen), '-') . $suffixStr;
            $suffix++;
        }

        return $candidate;
    }

    public static function generateVariantId(PDO $pdo, string $productHandle, string $size): string
    {
        $handlePart = Validator::slugify($productHandle, 100) ?: 'product';
        $sizePart = Validator::slugify($size, 40) ?: 'variant';
        $base = $handlePart . '-' . $sizePart;

        $candidate = $base;
        $suffix = 2;
        $check = $pdo->prepare('SELECT id FROM variants WHERE id = ? LIMIT 1');
        while (true) {
            $check->execute([$candidate]);
            if (!$check->fetch()) {
                return $candidate;
            }
            $suffixStr = '-' . $suffix;
            $maxBaseLen = max(1, 155 - strlen($suffixStr));
            $candidate = rtrim(substr($base, 0, $maxBaseLen), '-') . $suffixStr;
            $suffix++;
        }
    }

    public static function defaultVariantSku(array $product, string $handle, string $size): string
    {
        $rawSku = trim((string) ($product['sku'] ?? ''));
        $skuBase = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $rawSku !== '' ? $rawSku : $handle));
        $skuBase = substr($skuBase, 0, 10) ?: 'SKU';
        $sizeToken = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $size)) ?: 'OS';
        return $skuBase . '-' . $sizeToken;
    }

    public static function syncProductSizesInPayload(PDO $pdo, string $handle): void
    {
        $stmt = $pdo->prepare('SELECT id, payload FROM products WHERE handle = ? LIMIT 1');
        $stmt->execute([$handle]);
        $prod = $stmt->fetch();
        if (!$prod) {
            return;
        }
        $payload = json_decode((string) ($prod['payload'] ?? '{}'), true);
        if (!is_array($payload)) {
            $payload = [];
        }

        $vStmt = $pdo->prepare('SELECT size FROM variants WHERE product_handle = ? AND deleted_at IS NULL ORDER BY id ASC');
        $vStmt->execute([$handle]);
        $sizes = array_values(array_map(fn($r) => (string) $r['size'], $vStmt->fetchAll()));

        if (count($sizes) === 1 && strcasecmp($sizes[0], 'One size') === 0 && empty($payload['sizes'])) {
            $payload['sizes'] = [];
        } else {
            $payload['sizes'] = $sizes;
        }

        $upd = $pdo->prepare('UPDATE products SET payload = ? WHERE id = ?');
        $upd->execute([json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $prod['id']]);
    }

    public static function index(): void
    {
        $includeDeleted = isset($_GET['include_deleted']) && $_GET['include_deleted'] === '1';
        $q = trim((string) ($_GET['q'] ?? ''));
        $category = trim((string) ($_GET['category'] ?? ''));
        $collection = trim((string) ($_GET['collection'] ?? ''));
        $featured = $_GET['featured'] ?? null;
        $page = max(1, (int) ($_GET['page'] ?? 1));
        $limit = min(100, max(1, (int) ($_GET['limit'] ?? 50)));
        $offset = ($page - 1) * $limit;

        $where = [];
        $params = [];
        if (!$includeDeleted) {
            $where[] = 'deleted_at IS NULL';
        }
        if ($q !== '') {
            $where[] = '(title LIKE ? OR handle LIKE ? OR category LIKE ? OR sku LIKE ?)';
            $like = '%' . $q . '%';
            array_push($params, $like, $like, $like, $like);
        }
        if ($category !== '') {
            $where[] = 'category = ?';
            $params[] = $category;
        }
        if ($featured === '1' || $featured === 'true') {
            $where[] = 'featured = 1';
        }
        if ($collection !== '') {
            $where[] = 'JSON_CONTAINS(payload, ?, \'$.collections\')';
            $params[] = json_encode($collection);
        }

        $sqlWhere = $where ? ('WHERE ' . implode(' AND ', $where)) : '';
        $countStmt = db()->prepare("SELECT COUNT(*) FROM products $sqlWhere");
        $countStmt->execute($params);
        $total = (int) $countStmt->fetchColumn();

        $stmt = db()->prepare(
            "SELECT * FROM products $sqlWhere ORDER BY created_at DESC, featured DESC, title ASC LIMIT $limit OFFSET $offset"
        );
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $products = [];
        foreach ($rows as $row) {
            $products[] = ProductMapper::rowToProduct(
                $row,
                self::imagesFor($row['handle']),
                self::variantsFor($row['handle'])
            );
        }

        Response::ok([
            'products' => $products,
            'pagination' => [
                'page' => $page,
                'limit' => $limit,
                'total' => $total,
                'pages' => (int) ceil($total / $limit),
            ],
        ]);
    }

    public static function show(array $params): void
    {
        $handle = $params['handle'] ?? '';
        $row = self::findRow($handle, true);
        if (!$row || ($row['deleted_at'] && !isset($_GET['include_deleted']))) {
            Response::error('Product not found.', 404);
        }
        $product = ProductMapper::rowToProduct(
            $row,
            self::imagesFor($row['handle']),
            self::variantsFor($row['handle'])
        );
        Response::ok(['product' => $product, 'variants' => $product['_variants'] ?? []]);
    }

    public static function create(): void
    {
        $body = request_json();
        $product = $body['product'] ?? $body;
        if (!is_array($product)) {
            Response::error('Invalid product payload.', 400);
        }

        $submittedVariants = null;
        if (array_key_exists('variants', $body) && is_array($body['variants'])) {
            $submittedVariants = $body['variants'];
        } elseif (array_key_exists('variants', $product) && is_array($product['variants'])) {
            $submittedVariants = $product['variants'];
        }

        $title = trim((string) ($product['title'] ?? ''));
        $product['title'] = $title;

        $errors = Validator::requireFields($product, ['title', 'price']);
        if ($err = Validator::positiveNumber($product['price'] ?? null, 'price')) {
            $errors['price'] = $err;
        }
        if (isset($product['compareAt']) && $product['compareAt'] !== '' && $product['compareAt'] !== null) {
            if ($err = Validator::positiveNumber($product['compareAt'], 'compareAt')) {
                $errors['compareAt'] = $err;
            }
        }
        $rawHandle = trim((string) ($product['handle'] ?? ''));
        if ($rawHandle !== '' && Validator::slugify($rawHandle, 140) === '') {
            $errors['handle'] = 'Handle must contain letters or numbers.';
        }
        if ($submittedVariants !== null) {
            if (count($submittedVariants) === 0) {
                $errors['variants'] = 'Select at least one variant.';
            } else {
                foreach ($submittedVariants as $idx => $v) {
                    if (!is_array($v) || trim((string) ($v['size'] ?? '')) === '') {
                        $errors['variants'] = 'Each variant must have a size.';
                        break;
                    }
                    if (isset($v['price']) && $v['price'] !== '' && $v['price'] !== null) {
                        if ($err = Validator::positiveNumber($v['price'], 'variant price')) {
                            $errors['variants'] = $err;
                            break;
                        }
                    }
                    if (isset($v['stock']) && $v['stock'] !== '' && $v['stock'] !== null) {
                        if ($err = Validator::integer($v['stock'], 'stock')) {
                            $errors['variants'] = $err;
                            break;
                        }
                        if ((int) $v['stock'] < 0) {
                            $errors['variants'] = 'Variant stock cannot be negative.';
                            break;
                        }
                    }
                }
            }
        }
        if ($errors) {
            Response::validation($errors);
        }

        $pdo = db();
        $handle = self::resolveUniqueHandle($pdo, $rawHandle, $title);
        $product['handle'] = $handle;

        $imagesInput = is_array($product['images'] ?? null) ? $product['images'] : [];
        $product['images'] = self::storeImages($imagesInput, $handle);

        $pdo->beginTransaction();
        try {
            $cols = ProductMapper::productToColumns($product);
            $stmt = $pdo->prepare(
                'INSERT INTO products
                (handle, title, short_description, description, price, compare_at, rating, reviews,
                 brand, status, product_type, kind, category, sku, featured, sold_out, payload)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
            );
            $stmt->execute([
                $cols['handle'], $cols['title'], $cols['short_description'], $cols['description'],
                $cols['price'], $cols['compare_at'], $cols['rating'], $cols['reviews'],
                $cols['brand'], $cols['status'], $cols['product_type'], $cols['kind'],
                $cols['category'], $cols['sku'], $cols['featured'], $cols['sold_out'], $cols['payload'],
            ]);

            self::syncImages($pdo, $handle, $product['images'] ?? []);
            if ($submittedVariants !== null) {
                self::syncVariants($pdo, $handle, $product, $submittedVariants, true);
                self::syncProductSizesInPayload($pdo, $handle);
            } else {
                self::syncVariantsFromProduct($pdo, $product);
            }

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            error_log($e->getMessage());
            Response::error('Unable to create the product. Please check the information and try again.', 500);
        }

        $row = self::findRow($handle, true);
        $out = ProductMapper::rowToProduct($row, self::imagesFor($handle), self::variantsFor($handle));
        Response::ok(['product' => $out, 'variants' => $out['_variants'] ?? []], 'Product created successfully.', 201);
    }

    public static function update(array $params): void
    {
        $currentHandle = $params['handle'] ?? '';
        $row = self::findRow($currentHandle, true);
        if (!$row) {
            Response::error('Product not found.', 404);
        }

        $productId = (int) $row['id'];
        $body = request_json();
        $patch = $body['product'] ?? $body['patch'] ?? $body;
        if (!is_array($patch)) {
            Response::error('Invalid product payload.', 400);
        }

        $hasVariantsPayload = array_key_exists('variants', $body)
            || array_key_exists('variants', $patch);
        $submittedVariants = null;
        if (array_key_exists('variants', $body)) {
            $submittedVariants = $body['variants'];
        } elseif (array_key_exists('variants', $patch)) {
            $submittedVariants = $patch['variants'];
        }

        $existing = ProductMapper::rowToProduct($row, self::imagesFor($currentHandle));
        unset($existing['_variants'], $existing['deleted'], $existing['id']);

        $merged = array_merge($existing, $patch);
        $merged['title'] = trim((string) ($merged['title'] ?? ''));

        $errors = [];
        if ($merged['title'] === '') {
            $errors['title'] = 'Title is required.';
        }
        if ($err = Validator::positiveNumber($merged['price'] ?? null, 'price')) {
            $errors['price'] = $err;
        }
        if (isset($merged['compareAt']) && $merged['compareAt'] !== '' && $merged['compareAt'] !== null) {
            if ($err = Validator::positiveNumber($merged['compareAt'], 'compareAt')) {
                $errors['compareAt'] = $err;
            }
        }

        $pdo = db();
        $newHandle = $currentHandle;
        if (array_key_exists('handle', $patch)) {
            $requestedRaw = trim((string) ($patch['handle'] ?? ''));
            if ($requestedRaw !== '' && $requestedRaw !== $currentHandle) {
                $slugged = Validator::slugify($requestedRaw, 140);
                if ($slugged === '') {
                    $errors['handle'] = 'Handle must contain letters or numbers.';
                } else {
                    $newHandle = self::resolveUniqueHandle($pdo, $slugged, $merged['title'], $productId);
                }
            }
        }
        $merged['handle'] = $newHandle;

        // Validate variants payload and variant ownership before opening transaction
        $existingActive = self::variantsFor($currentHandle);
        $existingById = [];
        foreach ($existingActive as $ev) {
            $existingById[(string) $ev['id']] = $ev;
        }

        if ($hasVariantsPayload) {
            if (!is_array($submittedVariants) || count($submittedVariants) === 0) {
                $errors['variants'] = 'Select at least one variant.';
            } else {
                foreach ($submittedVariants as $v) {
                    if (!is_array($v) || trim((string) ($v['size'] ?? '')) === '') {
                        $errors['variants'] = 'Each variant must have a size.';
                        break;
                    }
                    if (isset($v['price']) && $v['price'] !== '' && $v['price'] !== null) {
                        if ($err = Validator::positiveNumber($v['price'], 'variant price')) {
                            $errors['variants'] = $err;
                            break;
                        }
                    }
                    if (isset($v['stock']) && $v['stock'] !== '' && $v['stock'] !== null) {
                        if ($err = Validator::integer($v['stock'], 'stock')) {
                            $errors['variants'] = $err;
                            break;
                        }
                        if ((int) $v['stock'] < 0) {
                            $errors['variants'] = 'Variant stock cannot be negative.';
                            break;
                        }
                    }
                    $vId = trim((string) ($v['id'] ?? ''));
                    if ($vId !== '' && !isset($existingById[$vId])) {
                        $checkStmt = $pdo->prepare('SELECT product_handle, deleted_at FROM variants WHERE id = ? LIMIT 1');
                        $checkStmt->execute([$vId]);
                        $found = $checkStmt->fetch();
                        if ($found && $found['product_handle'] !== $currentHandle) {
                            $errors['variants'] = "Variant '{$vId}' does not belong to this product.";
                            break;
                        }
                        if ($found && $found['deleted_at'] !== null) {
                            $errors['variants'] = "Variant '{$vId}' is no longer active.";
                            break;
                        }
                    }
                }
            }
        }

        if ($errors) {
            Response::validation($errors);
        }

        if (array_key_exists('images', $patch)) {
            $imagesInput = is_array($patch['images']) ? $patch['images'] : [];
            $merged['images'] = self::storeImages($imagesInput, $newHandle);
        }

        $pdo->beginTransaction();
        try {
            $cols = ProductMapper::productToColumns($merged);
            $stmt = $pdo->prepare(
                'UPDATE products SET handle=?, title=?, short_description=?, description=?, price=?, compare_at=?,
                 rating=?, reviews=?, brand=?, status=?, product_type=?, kind=?, category=?, sku=?,
                 featured=?, sold_out=?, payload=? WHERE id=?'
            );
            $stmt->execute([
                $newHandle, $cols['title'], $cols['short_description'], $cols['description'],
                $cols['price'], $cols['compare_at'], $cols['rating'], $cols['reviews'],
                $cols['brand'], $cols['status'], $cols['product_type'], $cols['kind'],
                $cols['category'], $cols['sku'], $cols['featured'], $cols['sold_out'],
                $cols['payload'], $productId,
            ]);

            if ($newHandle !== $currentHandle) {
                // product_images and variants cascade via FK ON UPDATE CASCADE,
                // keep wishlists and reviews linked if present.
                foreach (['wishlists', 'reviews'] as $table) {
                    try {
                        $pdo->prepare("UPDATE {$table} SET product_handle = ? WHERE product_handle = ?")
                            ->execute([$newHandle, $currentHandle]);
                    } catch (Throwable $ignored) {
                        // Optional table may not exist in minimal installs
                    }
                }
            }

            if (array_key_exists('images', $patch)) {
                self::syncImages($pdo, $newHandle, $merged['images'] ?? []);
            }

            if ($hasVariantsPayload && is_array($submittedVariants)) {
                self::syncVariants($pdo, $newHandle, $merged, $submittedVariants, false);
                self::syncProductSizesInPayload($pdo, $newHandle);
            } elseif (array_key_exists('sizes', $patch) && is_array($patch['sizes'])) {
                self::syncVariantsFromSizes($pdo, $newHandle, $merged, $patch['sizes']);
                self::syncProductSizesInPayload($pdo, $newHandle);
            }

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            error_log($e->getMessage());
            Response::error('Unable to save the product. Please check the information and try again.', 500);
        }

        $fresh = self::findRow($newHandle, true);
        $out = ProductMapper::rowToProduct($fresh, self::imagesFor($newHandle), self::variantsFor($newHandle));
        Response::ok(['product' => $out, 'variants' => $out['_variants'] ?? []], 'Product updated successfully.');
    }

    public static function delete(array $params): void
    {
        $handle = $params['handle'] ?? '';
        $row = self::findRow($handle, true);
        if (!$row) {
            Response::error('Product not found.', 404);
        }
        $stmt = db()->prepare('UPDATE products SET deleted_at = NOW() WHERE handle = ?');
        $stmt->execute([$handle]);
        Response::ok(['handle' => $handle], 'Product deleted successfully.');
    }

    public static function restore(array $params): void
    {
        $handle = $params['handle'] ?? '';
        $row = self::findRow($handle, true);
        if (!$row) {
            Response::error('Product not found.', 404);
        }
        $stmt = db()->prepare('UPDATE products SET deleted_at = NULL WHERE handle = ?');
        $stmt->execute([$handle]);
        $fresh = self::findRow($handle, true);
        $out = ProductMapper::rowToProduct($fresh, self::imagesFor($handle), self::variantsFor($handle));
        Response::ok(['product' => $out], 'Product restored successfully.');
    }

    /** Convert any base64 images to files named after the product handle. */
    private static function storeImages(array $images, string $handle): array
    {
        return array_map(fn($src) => ImageStore::normalize($src, $handle), array_values($images));
    }

    private static function syncImages(PDO $pdo, string $handle, array $images): void
    {
        $pdo->prepare('DELETE FROM product_images WHERE product_handle = ?')->execute([$handle]);
        $ins = $pdo->prepare(
            'INSERT INTO product_images (product_handle, url, sort_order) VALUES (?, ?, ?)'
        );
        foreach (array_values($images) as $i => $url) {
            if (!$url || !is_string($url)) {
                continue;
            }
            // Never store base64 in the DB: save as <handle>-xxxx.<ext> and keep only the URL.
            $url = ImageStore::normalize($url, $handle);
            $ins->execute([$handle, $url, $i]);
        }
    }

    private static function syncVariants(
        PDO $pdo,
        string $handle,
        array $product,
        array $submittedVariants,
        bool $isCreate
    ): void {
        $existingStmt = $pdo->prepare('SELECT * FROM variants WHERE product_handle = ? AND deleted_at IS NULL ORDER BY id ASC');
        $existingStmt->execute([$handle]);
        $existingRows = $existingStmt->fetchAll();

        $existingById = [];
        $existingBySize = [];
        foreach ($existingRows as $er) {
            $existingById[(string) $er['id']] = $er;
            $normSize = strtolower(trim((string) $er['size']));
            if (!isset($existingBySize[$normSize])) {
                $existingBySize[$normSize] = $er;
            }
        }

        $upd = $pdo->prepare(
            'UPDATE variants SET size = ?, color = ?, sku = ?, price = ?, compare_at = ?, stock = ?, low_stock_at = ?
             WHERE id = ? AND product_handle = ?'
        );
        $ins = $pdo->prepare(
            'INSERT INTO variants (id, product_handle, size, color, sku, price, compare_at, stock, low_stock_at)
             VALUES (?,?,?,?,?,?,?,?,?)'
        );

        $keptIds = [];
        $seenSizes = [];

        foreach ($submittedVariants as $v) {
            $size = trim((string) ($v['size'] ?? ''));
            if ($size === '') {
                continue;
            }
            $normSize = strtolower($size);
            $vId = trim((string) ($v['id'] ?? ''));

            // Match existing row by verified DB ID first; if new (no ID), avoid duplicate size
            $targetRow = null;
            if (!$isCreate && $vId !== '' && isset($existingById[$vId])) {
                $targetRow = $existingById[$vId];
            } elseif (!$isCreate && isset($existingBySize[$normSize]) && !isset($keptIds[$existingBySize[$normSize]['id']])) {
                $targetRow = $existingBySize[$normSize];
            }

            if ($targetRow === null && isset($seenSizes[$normSize])) {
                continue;
            }
            $seenSizes[$normSize] = true;

            if ($targetRow !== null) {
                $newSize = $size;
                $newColor = array_key_exists('color', $v) && $v['color'] !== null && trim((string) $v['color']) !== ''
                    ? trim((string) $v['color'])
                    : (string) $targetRow['color'];
                $newSku = array_key_exists('sku', $v) && trim((string) ($v['sku'] ?? '')) !== ''
                    ? trim((string) $v['sku'])
                    : (string) $targetRow['sku'];
                $newPrice = array_key_exists('price', $v) && $v['price'] !== '' && $v['price'] !== null
                    ? (int) $v['price']
                    : (int) $targetRow['price'];
                $newCompareAt = array_key_exists('compareAt', $v)
                    ? ($v['compareAt'] !== '' && $v['compareAt'] !== null ? (int) $v['compareAt'] : null)
                    : (isset($targetRow['compare_at']) ? (int) $targetRow['compare_at'] : null);
                $newStock = array_key_exists('stock', $v) && $v['stock'] !== '' && $v['stock'] !== null
                    ? max(0, (int) $v['stock'])
                    : (int) $targetRow['stock'];
                $newLowStockAt = array_key_exists('lowStockAt', $v) && $v['lowStockAt'] !== '' && $v['lowStockAt'] !== null
                    ? max(0, (int) $v['lowStockAt'])
                    : (int) ($targetRow['low_stock_at'] ?? 8);

                $upd->execute([
                    $newSize,
                    $newColor,
                    $newSku,
                    $newPrice,
                    $newCompareAt,
                    $newStock,
                    $newLowStockAt,
                    $targetRow['id'],
                    $handle,
                ]);
                $keptIds[(string) $targetRow['id']] = true;
            } else {
                $newId = self::generateVariantId($pdo, $handle, $size);
                $color = trim((string) ($v['color'] ?? $product['color'] ?? '—')) ?: '—';
                $sku = trim((string) ($v['sku'] ?? ''));
                if ($sku === '') {
                    $sku = self::defaultVariantSku($product, $handle, $size);
                }
                $price = isset($v['price']) && $v['price'] !== '' && $v['price'] !== null
                    ? (int) $v['price']
                    : (int) ($product['price'] ?? 0);
                $compareAt = array_key_exists('compareAt', $v)
                    ? ($v['compareAt'] !== '' && $v['compareAt'] !== null ? (int) $v['compareAt'] : null)
                    : (isset($product['compareAt']) && $product['compareAt'] !== '' ? (int) $product['compareAt'] : null);
                $stock = isset($v['stock']) && $v['stock'] !== '' && $v['stock'] !== null
                    ? max(0, (int) $v['stock'])
                    : (!empty($product['soldOut']) ? 0 : 20);
                $lowStockAt = isset($v['lowStockAt']) && $v['lowStockAt'] !== '' && $v['lowStockAt'] !== null
                    ? max(0, (int) $v['lowStockAt'])
                    : 8;

                $ins->execute([
                    $newId,
                    $handle,
                    $size,
                    $color,
                    $sku,
                    $price,
                    $compareAt,
                    $stock,
                    $lowStockAt,
                ]);
                $keptIds[$newId] = true;
            }
        }

        if (!$isCreate) {
            $del = $pdo->prepare('UPDATE variants SET deleted_at = NOW() WHERE id = ? AND product_handle = ? AND deleted_at IS NULL');
            foreach ($existingById as $existingId => $_) {
                if (!isset($keptIds[$existingId])) {
                    $del->execute([$existingId, $handle]);
                }
            }
        }
    }

    private static function syncVariantsFromSizes(PDO $pdo, string $handle, array $product, array $sizes): void
    {
        $cleanSizes = [];
        $seen = [];
        foreach ($sizes as $s) {
            $trimmed = trim((string) $s);
            if ($trimmed === '') {
                continue;
            }
            $key = strtolower($trimmed);
            if (!isset($seen[$key])) {
                $seen[$key] = true;
                $cleanSizes[] = $trimmed;
            }
        }
        if (!$cleanSizes) {
            $cleanSizes = ['One size'];
        }

        $existingRows = self::variantsFor($handle);
        $existingBySize = [];
        foreach ($existingRows as $er) {
            $existingBySize[strtolower(trim((string) $er['size']))] = $er;
        }

        $variantsPayload = [];
        foreach ($cleanSizes as $size) {
            $key = strtolower($size);
            if (isset($existingBySize[$key])) {
                $ev = $existingBySize[$key];
                $variantsPayload[] = [
                    'id' => $ev['id'],
                    'size' => $ev['size'],
                    'color' => $ev['color'],
                    'sku' => $ev['sku'],
                    'price' => (int) $ev['price'],
                    'compareAt' => isset($ev['compare_at']) ? (int) $ev['compare_at'] : null,
                    'stock' => (int) $ev['stock'],
                    'lowStockAt' => (int) ($ev['low_stock_at'] ?? 8),
                ];
            } else {
                $variantsPayload[] = [
                    'size' => $size,
                    'color' => $product['color'] ?? '—',
                    'sku' => self::defaultVariantSku($product, $handle, $size),
                    'price' => (int) ($product['price'] ?? 0),
                    'compareAt' => isset($product['compareAt']) ? (int) $product['compareAt'] : null,
                    'stock' => !empty($product['soldOut']) ? 0 : 20,
                    'lowStockAt' => 8,
                ];
            }
        }

        self::syncVariants($pdo, $handle, $product, $variantsPayload, false);
    }

    private static function syncVariantsFromProduct(PDO $pdo, array $product): void
    {
        $handle = $product['handle'];
        $sizes = $product['sizes'] ?? [];
        if (!$sizes) {
            $sizes = ['One size'];
        }

        $variantsPayload = [];
        foreach ($sizes as $size) {
            $sizeStr = trim((string) $size);
            if ($sizeStr === '') {
                continue;
            }
            $variantsPayload[] = [
                'size' => $sizeStr,
                'color' => $product['color'] ?? '—',
                'sku' => self::defaultVariantSku($product, $handle, $sizeStr),
                'price' => (int) ($product['price'] ?? 0),
                'compareAt' => isset($product['compareAt']) ? (int) $product['compareAt'] : null,
                'stock' => !empty($product['soldOut']) ? 0 : 20,
                'lowStockAt' => 8,
            ];
        }

        if ($variantsPayload) {
            self::syncVariants($pdo, $handle, $product, $variantsPayload, true);
        }
    }
}
