# StreamTube (Evaluation 1 MVP)
Needs: Node 18+, MongoDB running locally (or Atlas URI), ffmpeg installed (`ffmpeg -version`).

Terminal 1: cd server && npm i && npm start     (port 5000)
Terminal 2: cd client && npm i && npm run dev   (open http://localhost:5173)

Optional server/.env: MONGO_URI=... JWT_SECRET=...
Flow: Register -> Upload -> watch status go processing -> ready -> play, like, comment, watch later.
Next evaluations: S3 presigned multipart upload, BullMQ+Redis queue, CloudFront, batched view counts.
