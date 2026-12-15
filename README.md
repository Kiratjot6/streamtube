# StreamTube (Evaluation 1 MVP)
Needs: Node 18+, MongoDB running locally (or Atlas URI), ffmpeg installed (`ffmpeg -version`).

Terminal 1: cd server && npm i && npm start     (port 5000)
Terminal 2: cd client && npm i && npm run dev   (open http://localhost:5173)

Optional server/.env: MONGO_URI=... JWT_SECRET=...
Flow: Register -> Upload -> watch status go processing -> ready -> play, like, comment, watch later.
Signed-in viewers can resume videos, view watch history, continue playback from Home, and create playlists. Upload an optional WebVTT (.vtt) file with a video to provide captions. The player also supports playback speed and automatically starts the next available video. Comments support replies, likes, and author-only editing/deletion.
After signing in, users can update their display name, bio, and profile image from the Profile page. Email is read-only until verification is configured.
Creator channel pages are public and show the creator's name, profile image, bio, monthly membership price, and published videos. Open a channel from the creator name on a video card or watch page. Signed-in viewers can start a Stripe Checkout subscription from the channel page; subscribers see a subscribed status and can watch that creator's premium videos.
Next evaluations: S3 presigned multipart upload, BullMQ+Redis queue, CloudFront, batched view counts.

## Deploy to Render

The repository includes a Render Blueprint and Dockerfile. In Render, create a new Blueprint from this repository and deploy the `main` branch. Before the service can start, set `MONGO_URI` to a MongoDB Atlas connection string; Render generates `JWT_SECRET` automatically. The image includes FFmpeg and builds the client and API into one service.

The free service uses temporary local storage, so uploaded videos and avatars are not durable and may be removed when the service restarts or redeploys. Use persistent or object storage for durable uploads. Stripe checkout is currently restricted to test-mode keys.

## Premium videos and Stripe test checkout

Set your Stripe **test mode** keys in `server/.env` before starting the API:

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
CLIENT_URL=http://localhost:5173
```

Use Stripe CLI to forward test webhooks to the local server:

```sh
stripe listen --forward-to localhost:5000/api/stripe/webhook
```

Copy the `whsec_...` value printed by Stripe CLI into `STRIPE_WEBHOOK_SECRET`, then restart the API. In the upload form, set a monthly creator price in USD and choose whether the video is premium. A viewer signs in and subscribes from a premium video page; successful test checkout activates access through Stripe webhooks. Test cards and payment details are provided in Stripe's test mode documentation. Never use live keys for local test purchases.
