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

function parsePropertyId(value) {
    if (typeof value !== 'string') {
        return null;
    }
    const propertyId = Number(value);
    return Number.isSafeInteger(propertyId) && String(propertyId) === value ? propertyId : null;
}

function isReportDate(value) {
    if (value === '') {
        return true;
    }
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

app.param('propertyId', (req, res, next, value) => {
    const propertyId = parsePropertyId(value);
    if (propertyId === null) {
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

    const reportRequested = req.query.report === '1';
    const startDate = req.query.startDate ?? '';
    const endDate = req.query.endDate ?? '';
    let reportError;
    let report;

    if (reportRequested) {
        if (!isReportDate(startDate) || !isReportDate(endDate)) {
            reportError = 'Enter valid dates in YYYY-MM-DD format.';
        } else {
            try {
                const [[monthly, [community]]] = await db.execute(
                    'CALL GetPropertyReport(?, ?, ?)',
                    [propertyId, startDate || null, endDate || null],
                );
                report = { monthly, community };
            } catch (error) {
                if (error.code !== 'ER_SIGNAL_EXCEPTION') {
                    throw error;
                }
                reportError = error.sqlMessage;
            }
        }
    }

    const notice = saveNotices.get(req.query.notice);
    res.status(reportError ? 400 : 200).render('property', {
        property, propertyId, keyword, violations, notice, reportRequested, report, reportError,
        startDate: typeof startDate === 'string' ? startDate : '',
        endDate: typeof endDate === 'string' ? endDate : '',
    });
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

async function renderSavedProperties(res, notice, statusCode = 200, comparison = [], comparisonIds = []) {
    const [rows] = await db.execute(`
        SELECT p.property_id, p.street_address, s.status, s.nickname,
               h.history_id, h.old_status, h.new_status, h.changed_at
        FROM Saves s
        JOIN Property p ON p.property_id = s.property_id
        LEFT JOIN SavedPropertyStatusHistory h
            ON h.user_id = s.user_id AND h.property_id = s.property_id
        WHERE s.user_id = ?
        ORDER BY s.saved_at DESC, p.property_id, h.changed_at DESC, h.history_id DESC
    `, [demoUserId]);

    const properties = new Map();
    for (const { history_id, old_status, new_status, changed_at, ...property } of rows) {
        if (!properties.has(property.property_id)) {
            properties.set(property.property_id, { ...property, history: [] });
        }
        if (history_id !== null) {
            properties.get(property.property_id).history.push({ old_status, new_status, changed_at });
        }
    }

    res.status(statusCode).render('saved-properties', {
        properties: [...properties.values()],
        statuses: savedPropertyStatuses,
        notice,
        comparison,
        comparisonIds,
    });
}

async function compareSavedProperties(propertyIds) {
    const connection = await db.getConnection();
    const parameters = [demoUserId, ...propertyIds];

    try {
        await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');

        const [properties] = await connection.execute(`
            SELECT p.property_id, p.street_address, ca.name AS community_area,
                   COUNT(v.violation_id) AS violation_count,
                   COUNT(CASE WHEN v.status = 'OPEN' THEN 1 END) AS open_violation_count
            FROM Saves s
            JOIN Property p ON p.property_id = s.property_id
            JOIN CommunityArea ca ON ca.community_area_id = p.community_area_id
            LEFT JOIN BuildingViolation v ON v.property_id = p.property_id
            WHERE s.user_id = ? AND s.property_id IN (?, ?)
            GROUP BY p.property_id, p.street_address, ca.community_area_id, ca.name
        `, parameters);

        if (properties.length !== 2) {
            await connection.rollback();
            return null;
        }

        const [requests] = await connection.execute(`
            SELECT p.property_id, r.request_type, COUNT(r.request_id) AS request_count
            FROM Saves s
            JOIN Property p ON p.property_id = s.property_id
            JOIN CommunityArea ca ON ca.community_area_id = p.community_area_id
            LEFT JOIN ServiceRequest r ON r.community_area_id = ca.community_area_id
            WHERE s.user_id = ? AND s.property_id IN (?, ?)
            GROUP BY p.property_id, ca.community_area_id, r.request_type
            ORDER BY p.property_id, request_count DESC, r.request_type
        `, parameters);

        await connection.commit();
        return propertyIds.map(propertyId => ({
            ...properties.find(property => property.property_id === propertyId),
            requests: requests.filter(row => row.property_id === propertyId && row.request_count > 0),
        }));
    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            connection.destroy();
            throw new AggregateError([error, rollbackError], 'Saved property comparison failed.');
        }
        throw error;
    } finally {
        connection.release();
    }
}

app.get('/saved-properties', async (req, res) => {
    const { firstPropertyId, secondPropertyId } = req.query;
    if (firstPropertyId === undefined && secondPropertyId === undefined) {
        return renderSavedProperties(res, listNotices.get(req.query.notice));
    }

    const propertyIds = [firstPropertyId, secondPropertyId].map(parsePropertyId);
    if (propertyIds.includes(null) || propertyIds[0] === propertyIds[1]) {
        return renderSavedProperties(res, 'Choose two different saved properties.', 400, [], propertyIds);
    }

    const comparison = await compareSavedProperties(propertyIds);
    if (!comparison) {
        return renderSavedProperties(res, 'Both properties must be in Saved Properties.', 404, [], propertyIds);
    }

    return renderSavedProperties(res, undefined, 200, comparison, propertyIds);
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
