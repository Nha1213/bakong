import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { initDB } from "./model/index.js";
import generate_khqr_routes from './routes/generatekhqr.routes.js';
import check_khqr_routes from './routes/checkpayment.routes.js';

// Validate required environment variables
const requiredEnvVars = [
  'DB_NAME', 'DB_USER', 'DB_HOST',
  'BAKONG_ACCOUNT_NAME', 'BAKONG_ACCOUNT_USERNAME', 'BAKONG_PHONE_NUMBER',
  'BAKONG_ACCESS_TOKEN', 'BAKONG_PROD_BASE_API_URL', 'BAKONG_DEV_BASE_API_URL'
];

const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingVars.length > 0) {
  console.error('Missing required environment variables:', missingVars.join(', '));
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.use('/api', generate_khqr_routes);
app.use('/api', check_khqr_routes);

initDB();

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});