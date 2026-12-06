-- Run with SOURCE after selecting the database containing the Stage 3 tables.
CREATE TABLE IF NOT EXISTS SavedPropertyStatusHistory (
    history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    property_id INT NOT NULL,
    old_status VARCHAR(20) DEFAULT NULL,
    new_status VARCHAR(20) DEFAULT NULL,
    changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (history_id),
    KEY idx_saved_status_history (user_id, property_id, changed_at, history_id),
    CONSTRAINT fk_saved_status_history
        FOREIGN KEY (user_id, property_id)
        REFERENCES Saves (user_id, property_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

DROP TRIGGER IF EXISTS saves_after_status_update;
DROP PROCEDURE IF EXISTS GetPropertyReport;

DELIMITER $$

CREATE TRIGGER saves_after_status_update
AFTER UPDATE ON Saves
FOR EACH ROW
BEGIN
    IF NOT (CAST(OLD.status AS BINARY) <=> CAST(NEW.status AS BINARY)) THEN
        INSERT INTO SavedPropertyStatusHistory (user_id, property_id, old_status, new_status)
        VALUES (NEW.user_id, NEW.property_id, OLD.status, NEW.status);
    END IF;
END$$

-- Pass NULL for either date to use that end of the imported violation date range.
CREATE PROCEDURE GetPropertyReport(
    IN p_property_id INT,
    IN p_start_date DATE,
    IN p_end_date DATE
)
READS SQL DATA
SQL SECURITY INVOKER
BEGIN
    DECLARE v_community_area_id INT;
    DECLARE v_start_date DATE;
    DECLARE v_end_date DATE;

    IF NOT EXISTS (SELECT 1 FROM Property WHERE property_id = p_property_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Property not found.';
    END IF;

    SELECT community_area_id INTO v_community_area_id
    FROM Property
    WHERE property_id = p_property_id;

    SET v_start_date = p_start_date;
    SET v_end_date = p_end_date;

    IF p_start_date IS NULL OR p_end_date IS NULL THEN
        SELECT COALESCE(p_start_date, MIN(violation_date)),
               COALESCE(p_end_date, MAX(violation_date))
        INTO v_start_date, v_end_date
        FROM BuildingViolation;
    END IF;

    IF v_start_date > v_end_date THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'The effective start date must be on or before the end date.';
    END IF;

    SELECT DATE_FORMAT(v.violation_date, '%Y-%m') AS violation_month,
           v.status,
           COUNT(*) AS violation_count
    FROM Property p
    JOIN BuildingViolation v ON v.property_id = p.property_id
    JOIN ViolationType t ON t.violation_code = v.violation_code
    WHERE p.property_id = p_property_id
      AND v.violation_date BETWEEN v_start_date AND v_end_date
    GROUP BY violation_month, v.status
    ORDER BY violation_month, v.status;

    WITH community_property_counts AS (
        SELECT ca.community_area_id, ca.name AS community_area,
               p.property_id, COUNT(v.violation_id) AS violation_count
        FROM Property p
        JOIN CommunityArea ca ON ca.community_area_id = p.community_area_id
        LEFT JOIN BuildingViolation v ON v.property_id = p.property_id
            AND v.violation_date BETWEEN v_start_date AND v_end_date
        WHERE ca.community_area_id = v_community_area_id
        GROUP BY ca.community_area_id, ca.name, p.property_id
    )
    SELECT community_area, v_start_date AS start_date, v_end_date AS end_date,
           COUNT(*) AS property_count,
           AVG(violation_count) AS average_violation_count,
           MAX(CASE WHEN property_id = p_property_id THEN violation_count END)
               AS property_violation_count
    FROM community_property_counts
    GROUP BY community_area_id, community_area;
END$$

DELIMITER ;

/*
Saved-property comparison SQL, executed by app/app.js on one pooled connection.
Both SELECTs bind [current user ID, first property ID, second property ID].
The first result must contain two rows before running the second SELECT.

SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;

SELECT p.property_id, p.street_address, ca.name AS community_area,
       COUNT(v.violation_id) AS violation_count,
       COUNT(CASE WHEN v.status = 'OPEN' THEN 1 END) AS open_violation_count
FROM Saves s
JOIN Property p ON p.property_id = s.property_id
JOIN CommunityArea ca ON ca.community_area_id = p.community_area_id
LEFT JOIN BuildingViolation v ON v.property_id = p.property_id
WHERE s.user_id = ? AND s.property_id IN (?, ?)
GROUP BY p.property_id, p.street_address, ca.community_area_id, ca.name;

SELECT p.property_id, r.request_type, COUNT(r.request_id) AS request_count
FROM Saves s
JOIN Property p ON p.property_id = s.property_id
JOIN CommunityArea ca ON ca.community_area_id = p.community_area_id
LEFT JOIN ServiceRequest r ON r.community_area_id = ca.community_area_id
WHERE s.user_id = ? AND s.property_id IN (?, ?)
GROUP BY p.property_id, ca.community_area_id, r.request_type
ORDER BY p.property_id, request_count DESC, r.request_type;

COMMIT;

On a query failure or when either property is missing from this user's saves:
ROLLBACK;
*/
