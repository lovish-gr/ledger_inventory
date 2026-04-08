-- Create Database
CREATE DATABASE IF NOT EXISTS ledger_db;
USE ledger_db;

-- 1. Companies Table
CREATE TABLE IF NOT EXISTS companies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    manual_paid_amount DOUBLE DEFAULT 0
);

-- 2. Receipts/Ledger Table
CREATE TABLE IF NOT EXISTS receipts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    company_id INT NOT NULL,
    amount DOUBLE DEFAULT 0,
    paid_amount DOUBLE DEFAULT 0,
    recordDate DATE,
    imageUrl VARCHAR(500),
    status INT DEFAULT 0,
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);

-- 3. Inventory Table
CREATE TABLE IF NOT EXISTS inventory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    product_name VARCHAR(255) NOT NULL UNIQUE,
    quantity INT DEFAULT 0
);

-- 4. Initial Inventory Seed Data (Alphanumeric Only)
INSERT IGNORE INTO inventory (product_name, quantity) VALUES 
    ('TP633', 85),
    ('E487', 112),
    ('V237', 64),
    ('W0', 98),
    ('V243', 73),
    ('V308', 105),
    ('70668', 52),
    ('P1001', 140),
    ('V303', 88),
    ('V235', 67),
    ('V260', 121),
    ('V229', 94),
    ('V205', 79),
    ('E491', 134),
    ('V202', 56),
    ('V203', 115),
    ('V201', 82),
    ('TP677', 61),
    ('TP671', 148),
    ('V227', 77),
    ('V251', 91),
    ('V241B', 108),
    ('V264', 69),
    ('V2321', 83);