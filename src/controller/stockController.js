const db = require("../config/database");
const { spawn } = require("child_process");
const path = require("path");

exports.getDashboard = async (req, res) => {
  try {
    const [companies] = await db.query(`
            SELECT c.id, c.name, 
            COUNT(CASE WHEN r.status = 0 THEN r.id END) as unpaid_count, 
            IFNULL(SUM(CASE WHEN r.status = 0 THEN r.amount ELSE 0 END), 0) as total_unpaid 
            FROM companies c LEFT JOIN receipts r ON c.id = r.company_id GROUP BY c.id
        `);

    const [lowStock] = await db.query(
      "SELECT * FROM inventory WHERE quantity <= 10",
    );
    const [allProducts] = await db.query(
      "SELECT * FROM inventory ORDER BY product_name ASC",
    );

    res.render("index", { companies, lowStockItems: lowStock, allProducts });
  } catch (err) {
    res.status(500).send(err.message);
  }
};

// Senior dev tip: Use a centralized formatter for currency
const formatCurrency = (amount) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
};

// Function to update the company-wide paid amount
// Function to update the company-wide paid amount
exports.updateCompanyPayment = async (req, res) => {
    try {
        const { companyId, paidAmount } = req.body;
        await db.query(
            "UPDATE companies SET manual_paid_amount = ? WHERE id = ?",
            [parseFloat(paidAmount || 0), companyId]
        );
        res.redirect('/company/' + companyId);
    } catch (err) {
        res.status(500).send(err.message);
    }
};

exports.getCompanyDetails = async (req, res) => {
    try {
        const companyId = req.params.id;

        const [[company]] = await db.query("SELECT * FROM companies WHERE id = ?", [companyId]);
        const [rows] = await db.query(`
            SELECT *, DATE_FORMAT(recordDate, '%Y-%m-%d') as fmtDate 
            FROM receipts WHERE company_id = ? ORDER BY recordDate DESC`, 
        [companyId]);

        // Financial Logic
        let totalInvoiced = rows.reduce((acc, r) => acc + parseFloat(r.amount || 0), 0);
        
        // Use the manual input from the company table
        let totalPaid = parseFloat(company.manual_paid_amount || 0);
        let balance = totalInvoiced - totalPaid;

        res.render('company-details', { 
            receipts: rows, 
            companyName: company.name, 
            companyId,
            manualPaid: totalPaid,
            stats: {
                total: formatCurrency(totalInvoiced),
                paid: formatCurrency(totalPaid),
                balance: formatCurrency(balance)
            }
        });
    } catch (err) { res.status(500).send(err.message); }
};
/**
 * OCR UPLOAD: Handles Alphanumeric Normalization & Fuzzy Stock Updates
 */
exports.upsertReceiptAndStock = async (req, res) => {
  try {
    const filePath = req.file ? req.file.path : null;
    if (!filePath) return res.status(400).send("No image uploaded");

    const pythonPath = path.join(__dirname, "../../venv/bin/python");
    const scriptPath = path.join(__dirname, "../../ocr_processor.py");
    const python = spawn(pythonPath, [scriptPath, filePath]);

    let pythonData = "";
    python.stdout.on("data", (data) => {
      pythonData += data.toString();
    });

    // Inside the python.on('close') callback in stockController.js
    python.on("close", async () => {
      try {
        const result = JSON.parse(pythonData);
        const { extractedName, extractedDate, grandTotal, items } = result;

        // 1. SMART COMPANY SYNC
        // Because Python already fuzzy-matched the name to existing companies,
        // INSERT IGNORE will only create a new row if it's truly a new 80%+ different name.
        await db.query("INSERT IGNORE INTO companies (name) VALUES (?)", [
          extractedName,
        ]);
        const [[company]] = await db.query(
          "SELECT id FROM companies WHERE name = ?",
          [extractedName],
        );

        // 2. SAVE RECEIPT
        await db.query(
          "INSERT INTO receipts (company_id, amount, paid_amount, recordDate, imageUrl, status) VALUES (?, ?, 0, ?, ?, 0)",
          [
            company.id,
            grandTotal || 0,
            extractedDate || new Date(),
            `/uploads/${req.file.filename}`,
          ],
        );

        // 3. SMART INVENTORY SYNC
        if (items && Array.isArray(items)) {
          for (const item of items) {
            if (item.is_match) {
              // Match found: Decrease from that specific alphanumeric code
              await db.query(
                "UPDATE inventory SET quantity = quantity - ? WHERE product_name = ?",
                [item.Quantity, item.Product],
              );
            } else {
              // New code: Add as new inventory item
              await db.query(
                "INSERT INTO inventory (product_name, quantity) VALUES (?, ?)",
                [item.Product, item.Quantity],
              );
            }
          }
        }
        res.redirect("/");
      } catch (e) {
        console.error("OCR Final Sync Error:", e);
        res.redirect("/");
      }
    });
  } catch (err) {
    res.status(500).send(err.message);
  }
};

/**
 * FINANCE: Marks a slip as fully paid
 */
exports.markAsPaid = async (req, res) => {
  try {
    const id = req.params.id;
    if (isNaN(id)) return res.status(400).send("Invalid ID");
    await db.query("UPDATE receipts SET status = 1 WHERE id = ?", [id]);
    res.redirect("/company/" + id);
  } catch (err) {
    res.status(500).send(err.message);
  }
};

exports.addProduct = async (req, res) => {
  try {
    const { productName, initialQty } = req.body;
    await db.query(
      "INSERT INTO inventory (product_name, quantity) VALUES (?, ?) ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)",
      [productName, initialQty],
    );
    res.redirect("/");
  } catch (err) {
    res.status(500).send(err.message);
  }
};

exports.updateProductQty = async (req, res) => {
  try {
    const { productId, newQty } = req.body;

    await db.query("UPDATE inventory SET quantity = ? WHERE id = ?", [
      newQty,
      productId,
    ]);

    res.redirect("/");
  } catch (err) {
    console.error(err);
    res.status(500).send("Update Error: " + err.message);
  }
};
