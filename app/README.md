How to run locally

1. Install Node js 24 or newer and mysql 8
2. start mysql, create database named before_you_sign_chicago, select that database and run the sql file provided
3. open terminal in project repo, then cd into the app directory, then run npm ci
4. in the app folder, create a .env file, you can look at the example for whats required, fill in the db user and db password with your credentials
5. run npm start and open http://localhost:3000
6. search for any address and see if theres any results, case insensitive, try 1721 W Henderson St as an example