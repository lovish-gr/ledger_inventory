const express = require('express');
const router = express.Router();
const stockController = require('../controller/stockController');
const upload = require('../config/multer');

const path = require('path');

// Import the modern Stock/Finance Controller

// Import Multer config for handling local image uploads

/**
 * @route   GET /
 * @desc    Main Dashboard - Shows Company Cards & Stock Alerts
 */
router.get('/', stockController.getDashboard);

/**
 * @route   POST /save
 * @desc    Process New Slip - Handles Upload, DB entry, and AI OCR
 */
router.post('/save', upload.single('image'), stockController.upsertReceiptAndStock);

/**
 * @route   GET /company/:id
 * @desc    Detailed Ledger - Shows Paid vs Unpaid receipts for a specific company
 */
router.get('/company/:id', stockController.getCompanyDetails);

/**
 * @route   GET /mark-paid/:id
 * @desc    Finance Action - Moves a receipt from 'Unpaid' to 'Paid' status
 */
router.get('/mark-paid/:id', stockController.markAsPaid);

router.post('/add-product', stockController.addProduct);

router.post('/update-product', stockController.updateProductQty);

router.post('/update-company-payment', stockController.updateCompanyPayment);

module.exports = router;
