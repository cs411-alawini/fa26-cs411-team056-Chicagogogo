-- Keep this user_id in sync with app.js. An ID reserved by a different user
-- produces a duplicate-key error, leaving that user and their saves intact.
INSERT INTO `User` (user_id, email, display_name)
SELECT 411042, 'stage42-demo@example.invalid', 'Stage 4.2 Demo'
WHERE NOT EXISTS (
    SELECT 1
    FROM `User`
    WHERE user_id = 411042 AND email = 'stage42-demo@example.invalid'
);
