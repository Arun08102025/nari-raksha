# Nari Raksha

**Nari Raksha** is a full-stack women's safety and emergency response mobile application built with React Native (Expo) and Node.js/Express. It combines one-tap SOS alerts, live GPS location sharing, trusted contact notifications, nearby police station lookup, 112 emergency dialing, and **Sakshi AI**—a multilingual safety assistant supporting English, Kannada, and Hindi.

## Live Architecture
- **Mobile Client (\/mobile\):** Expo React Native (TypeScript) standalone Android APK built via EAS (\preview\ profile).
- **Backend API (\/backend\):** Node.js & Express server deployed on Render at \https://nari-raksha.onrender.com\.
- **Database:** PostgreSQL (\schema.sql\ & \db.js\) storing guardian/admin accounts, trusted contacts, incident reports, and verified police station records.
- **AI Assistant (\Sakshi AI\):** Powered by Google Gemini API for personal safety guidance, safe transit tips, and emergency check-in steps.

## Core Features
- **One-Tap SOS & 112 Integration:** Immediate emergency alert dispatch with live GPS coordinates and direct \112\ helpline dialing.
- **Sakshi AI Safety Bot:** Multilingual conversational assistant (\EN\, \ಕನ್ನಡ\, \हिंदी\) with quick-action safety prompts.
- **Safe Havens & Police Stations:** Preloaded police station directory and location-aware safe haven routing.
- **Incident Reporting & Admin Dashboard:** Structured incident submission (\eport.tsx\) and administrative monitoring (\dmin.tsx\).

## Project Structure
- \ackend/\: \db.js\, \schema.sql\, \server.js\, \package.json\
- \mobile/\: \pp/\ (login, sakshi, report, admin, safe-havens, settings), \ssets/images/\, \constants/api.ts\, \pp.json\, \eas.json\

## Local Setup
1. **Backend:** \cd backend && npm install\, configure \ackend/.env\ (\PORT\, \DATABASE_URL\, \GEMINI_API_KEY\, \ADMIN_ID\, \ADMIN_PASSCODE\, \SMTP_USER\, \SMTP_PASS\), then run \
ode server.js\.
2. **Mobile:** \cd mobile && npm install\, then run \
px expo start\ (or \
px eas-cli@latest build -p android --profile preview\ for a standalone APK).