@echo off
TITLE ROTRA Server
echo Starting ROTRA Server...
echo.
echo ==========================================
echo URL: http://localhost:3000
echo Admin: admin.com / admin@123
echo ==========================================
echo.
echo Opening browser...
start http://localhost:3000
node server.js
pause
