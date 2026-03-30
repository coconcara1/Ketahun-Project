import express from 'express';
import { supabase } from '../supabaseClient.js';

const router = express.Router();

// GET all locations
router.get('/', async (req, res) => {
  try {
    const response = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/locations`,
      {
        method: 'GET',
        headers: {
          apikey: process.env.SUPABASE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_KEY}`,
        },
      }
    );

    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(500).json(err);
  }
});

// ADD new location
router.post('/', async (req, res) => {
  const { name, lat, lng } = req.body;

  const { data, error } = await supabase
    .from('locations')
    .insert([{ name, lat, lng }]);

  if (error) return res.status(500).json(error);

  res.json(data);
});

export default router;