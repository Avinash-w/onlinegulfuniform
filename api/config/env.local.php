<?php

// Local XAMPP configuration. Selected only for localhost/127.0.0.1 requests.
return [
    'db_host' => '127.0.0.1',
    'db_port' => '3306',
    'db_name' => 'evaranest',
    'db_user' => 'root',
    'db_pass' => '',
    'db_charset' => 'utf8mb4',
    'api_base_url' => 'http://localhost/juneberry/api',
    'cors_origins' => implode(',', [
        'http://localhost', 'http://127.0.0.1',
        'http://localhost:5173', 'http://127.0.0.1:5173',
        'http://localhost:5174', 'http://127.0.0.1:5174',
        'http://localhost:5175', 'http://127.0.0.1:5175',
        'http://localhost:5176', 'http://127.0.0.1:5176',
    ]),
    'token_ttl' => 604800,
    'storefront_url' => 'http://localhost:5174',
    'smtp_enabled' => false,
    'smtp_host' => 'smtp.gmail.com',
    'smtp_port' => 587,
    'smtp_encryption' => 'tls',
    'smtp_user' => '',
    'smtp_pass' => '',
    'mail_from_email' => 'support@onlinegulfuniform.com',
    'mail_from_name' => 'Online Gulf Uniform',
    'smtp_timeout' => 15,
];
