import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import locationRoutes from './routes/locations.js';
import layerRoutes from './routes/layers.js';
import catchmentRoutes from './routes/catchments.js';
import tutorialRoutes from './routes/tutorials.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '../client')));
app.use('/api/locations', locationRoutes);
app.use('/api/layers', layerRoutes);
app.use('/api/catchments', catchmentRoutes);
app.use('/api/tutorials', tutorialRoutes);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

app.get('/tutorials', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/tutorials.html'));
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});



