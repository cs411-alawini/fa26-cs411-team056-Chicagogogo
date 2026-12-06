How to run locally

1. Install Node js 24 or newer and mysql 8
2. start mysql, create database named before_you_sign_chicago, select that database and run the sql file provided
3. open terminal in project repo, then cd into the app directory, then run npm ci
4. in the app folder, create a .env file, you can look at the example for whats required, fill in the db user and db password with your credentials
5. run npm start and open http://localhost:3000
6. search for any address and see if theres any results, case insensitive, try 1721 W Henderson St as an example

## Prepare the Stage 4.2 demo user on Windows

In PowerShell, run from the repository root against the imported development database.

```powershell
Set-Location app
& 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe' --host=127.0.0.1 --port=3306 --user=root --password --execute="source seed_demo_user.sql" before_you_sign_chicago_dev
npm.cmd start
```

Use your MySQL installation path and a database account that can insert into `User`. Set `DB_NAME=before_you_sign_chicago_dev` in `app/.env` for this database. The seed can be run again and keeps existing saves for demo user `411042`.
