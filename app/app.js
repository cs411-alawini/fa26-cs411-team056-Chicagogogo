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
const demoUserId = 411042; // Keep in sync with seed_demo_user.sql.
const savedPropertyStatuses = ['interested', 'toured', 'dismissed'];
const saveNotices = new Map([
    ['saved', 'Property saved.'],
    ['duplicate', 'This property is already in Saved Properties.'],
]);
const listNotices = new Map([
    ['updated', 'Saved property updated.'],
    ['removed', 'Property removed from Saved Properties.'],
    ['missing', 'This property is no longer in Saved Properties.'],
]);

app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false }));

app.param('propertyId', (req, res, next, value) => {
    const propertyId = Number(value);
    if (!Number.isSafeInteger(propertyId) || String(propertyId) !== value) {
        return res.status(404).send('Property not found.');
    }

    req.propertyId = propertyId;
    next();
});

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
    const { propertyId } = req;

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

    const notice = saveNotices.get(req.query.notice);
    res.render('property', { property, propertyId, keyword, violations, notice });
});

app.post('/properties/:propertyId/save', async (req, res) => {
    const { propertyId } = req;
    const query = new URLSearchParams();
    if (typeof req.query.keyword === 'string' && req.query.keyword) {
        query.set('keyword', req.query.keyword);
    }

    try {
        const [result] = await db.execute(`
            INSERT INTO Saves (user_id, property_id, status, saved_at)
            SELECT ?, property_id, ?, CURRENT_TIMESTAMP
            FROM Property
            WHERE property_id = ?
        `, [demoUserId, 'interested', propertyId]);

        if (result.affectedRows === 0) {
            return res.status(404).send('Property not found.');
        }
        query.set('notice', 'saved');
    } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') {
            throw error;
        }
        query.set('notice', 'duplicate');
    }

    res.redirect(303, `/properties/${propertyId}?${query}`);
});

async function renderSavedProperties(res, notice, statusCode = 200) {
    const [properties] = await db.execute(`
        SELECT p.property_id, p.street_address, s.status, s.nickname
        FROM Saves s
        JOIN Property p ON p.property_id = s.property_id
        WHERE s.user_id = ?
        ORDER BY s.saved_at DESC, p.property_id
    `, [demoUserId]);

    res.status(statusCode).render('saved-properties', {
        properties,
        statuses: savedPropertyStatuses,
        notice,
    });
}

app.get('/saved-properties', async (req, res) => {
    await renderSavedProperties(res, listNotices.get(req.query.notice));
});

app.post('/saved-properties/:propertyId/update', async (req, res) => {
    const { status, nickname } = req.body ?? {};
    if (!savedPropertyStatuses.includes(status)) {
        return renderSavedProperties(res, 'Choose interested, toured, or dismissed.', 400);
    }

    if (typeof nickname !== 'string' || [...nickname.trim()].length > 100) {
        return renderSavedProperties(res, 'Nickname must be at most 100 characters.', 400);
    }

    const [result] = await db.execute(`
        UPDATE Saves
        SET status = ?, nickname = ?
        WHERE user_id = ? AND property_id = ?
    `, [status, nickname.trim() || null, demoUserId, req.propertyId]);

    res.redirect(303, `/saved-properties?notice=${result.affectedRows ? 'updated' : 'missing'}`);
});

app.post('/saved-properties/:propertyId/remove', async (req, res) => {
    const [result] = await db.execute(`
        DELETE FROM Saves
        WHERE user_id = ? AND property_id = ?
    `, [demoUserId, req.propertyId]);

    res.redirect(303, `/saved-properties?notice=${result.affectedRows ? 'removed' : 'missing'}`);
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});
