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

app.get('/', async (req, res) => {
    const address = typeof req.query.address === 'string'
        ? req.query.address.trim()
        : '';

    if (!address) {
        return res.render('index', { address, properties: [] });
    }

    const [properties] = await db.execute(`
        SELECT property_id, street_address, zip_code,
               street_address = ? AS exact_match
        FROM Property
        WHERE LOCATE(?, street_address) > 0
        ORDER BY exact_match DESC, street_address, property_id
        LIMIT 25
    `, [address, address]);

    const exactMatches = properties.filter(property => property.exact_match);
    if (exactMatches.length === 1) {
        return res.redirect(`/properties/${exactMatches[0].property_id}`);
    }

    res.render('index', { address, properties });
});

app.get('/properties/:propertyId', async (req, res) => {
    const propertyId = Number(req.params.propertyId);
    if (!Number.isSafeInteger(propertyId) || String(propertyId) !== req.params.propertyId) {
        return res.status(404).send('Property not found.');
    }

    const [[property]] = await db.execute(`
        SELECT p.street_address, p.zip_code, ca.name AS community_area
        FROM Property p
        JOIN CommunityArea ca ON p.community_area_id = ca.community_area_id
        WHERE p.property_id = ?
    `, [propertyId]);

    if (!property) {
        return res.status(404).send('Property not found.');
    }

    const keyword = typeof req.query.keyword === 'string'
        ? req.query.keyword.trim()
        : '';
    const [violations] = await db.execute(`
        SELECT v.violation_date, v.status, t.description
        FROM BuildingViolation v
        JOIN ViolationType t ON v.violation_code = t.violation_code
        WHERE v.property_id = ?
          AND (? = '' OR LOCATE(?, t.description) > 0 OR LOCATE(?, t.violation_code) > 0)
        ORDER BY v.violation_date DESC, v.violation_id DESC
    `, [propertyId, keyword, keyword, keyword]);

    res.render('property', { property, keyword, violations });
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});
