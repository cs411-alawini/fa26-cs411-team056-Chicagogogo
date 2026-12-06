# Run Before You Sign Chicago on Windows

Use Node.js 24 or later and MySQL 8.4. In PowerShell, start from the repository root. Adjust the MySQL executable path, port and account for your installation.

```powershell
Set-Location app
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
& $mysql --host=127.0.0.1 --port=3306 --user=root --password
```

If you are setting up a **new, empty** development database, create it and import the Stage 3 data in the MySQL client.

```sql
CREATE DATABASE before_you_sign_chicago_dev;
USE before_you_sign_chicago_dev;
source before_you_sign_chicago_clean.sql
```

For both a fresh setup and an existing Stage 3 development database, run the following in the MySQL client. You can rerun these two scripts and keep existing saves and status history.

```sql
USE before_you_sign_chicago_dev;
source seed_demo_user.sql
source ../doc/stage4_advanced.sql
exit
```

Back in PowerShell, run `npm.cmd ci`. For a first setup, copy `.env.example` to `.env`. Set `DB_NAME=before_you_sign_chicago_dev` and fill in `DB_HOST`, `DB_PORT`, `DB_USER` and `DB_PASSWORD` for your MySQL account. The web account needs read access to the data, permission to insert, update and delete saves, and `EXECUTE` on `GetPropertyReport`. Run `npm.cmd start` from `app` and open [http://localhost:3000](http://localhost:3000).

## Verify Stage 4.2 in the browser

1. Search for **1721 W Henderson St**. Filter the building violations with `roof`, then clear the filter to see all records again. Click **Save Property** twice. The second click should show the duplicate notice, and **Saved Properties** should list the address once.
2. On the Henderson detail page, click **Generate report** with both dates blank. Check the effective date range, the table grouped by month and recorded status, and the community average and sample size. The sample includes all imported properties in that community, including properties with zero violations in the selected period. Run again with a narrower date range, then try a start date after the end date and check for the validation message. The keyword field filters the original violation list.
3. Open **Saved Properties**. For a newly saved Henderson address, change **interested** to **toured** and click **Update**. Check for one entry in **Status history**. Change only the nickname, click **Update**, then click **Update** again with the same values. The history count should stay the same.
4. Search for **2031 S Clark St**, save it and return to **Saved Properties**. Select Henderson first and Clark second, then click **Compare properties**. Check the two columns for total and OPEN building violations, and the tables labeled **Community-level 311 requests by type**. The comparison uses all imported records. Selecting the same address twice should show a validation message.
5. Remove the Henderson address, then save it again and return to **Saved Properties**. It should have status **interested** and an empty history. Removing a save also deletes its status history.
