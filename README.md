# ROTRA — Pothole Reporter

Web app for reporting potholes, assigning road engineers, and tracking repairs across citizen, admin, contractor, ambulance, and toll portals.

## Stack

- **Backend:** Node.js, Express, MongoDB (Mongoose)
- **Frontend:** HTML, CSS, JavaScript (`public/`)
- **Maps:** Leaflet, OpenStreetMap

## Setup

1. Clone the repository and install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and fill in your values:

   ```bash
   copy .env.example .env
   ```

   Set `MONGODB_URI` to your MongoDB connection string (local or [MongoDB Atlas](https://www.mongodb.com/atlas)).

3. Start the server:

   ```bash
   npm start
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project structure

| Path | Description |
|------|-------------|
| `server.js` | API, auth sessions, file uploads |
| `public/` | Portal UI (`main.html`, `script.js`, `style.css`) |
| `uploads/` | Uploaded images (not committed; created at runtime) |
| `projects.json` | Static road contract data |

## Security

- Never commit `.env` — it is listed in `.gitignore`.
- Do not push real API keys or database passwords to GitHub.

## License

ISC
