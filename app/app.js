const express = require('express');
const mysql = require('mysql2/promise');

const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    dateStrings: true,
});

const app = express();
const port = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.use(express.static('public'));

app.get('/', async (req, res, next) => {
    const address = typeof req.query.address === 'string'
        ? req.query.address.trim()
        : '';
    let violations = [];

    if (address) {
        try {
            [violations] = await db.execute(`
                SELECT v.violation_date, v.status, t.description
                FROM Property p
                JOIN BuildingViolation v ON p.property_id = v.property_id
                JOIN ViolationType t ON t.violation_code = v.violation_code
                WHERE p.street_address = ?
                ORDER BY v.violation_date DESC, v.violation_id DESC
            `, [address.toUpperCase()]);
        } catch (error) {
            return next(error);
        }
    }

    res.render('index', { address, violations });
});
app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});