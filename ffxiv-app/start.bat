@echo off
echo.
echo  ========================================
echo   FFXIV Explorer - Starting Server...
echo  ========================================
echo.
set NODE="C:\Users\thela\AppData\Local\Programs\cursor\resources\app\resources\helpers\node.exe"
if not exist %NODE% (
  echo  ERROR: Node.js not found at expected path.
  echo  Please install Node.js from https://nodejs.org
  pause
  exit /b 1
)
echo  Using Node.js: %NODE%
echo.
%NODE% server.js
pause
