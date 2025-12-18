// Impor library yang dibutuhkan
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

// Konfigurasi koneksi database menggunakan variabel dari .env
const db = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_DATABASE,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

// Inisialisasi aplikasi Express
const app = express();
app.use(cors());
app.use(express.static('.'));

// Serve the main HTML file
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/index.html');
});

// Membuat API Endpoint untuk mengambil data depot sebagai GeoJSON
app.get('/api/depots', async (req, res) => {
  try {
    // Query SQL yang diperbarui untuk menyertakan foto dan produk
    const query = `
      SELECT jsonb_build_object(
        'type', 'FeatureCollection',
        'features', jsonb_agg(feature)
      ) AS geojson
      FROM (
        SELECT jsonb_build_object(
          'type', 'Feature',
          'geometry', ST_AsGeoJSON(geom)::jsonb,
          'properties', to_jsonb(row) - 'geom'
        ) AS feature
        FROM (
          SELECT 
            d.id_depots,
            d.nama_depots,
            d.alamat_depots,
            d.jam_operasional,
            d.nomor_telepon,
            d.delivery,
            d.metode_pembayaran,
            d.jenis_depot,
            d.info_ongkir,
            d.geom,
            STRING_AGG(DISTINCT photos.photo_url, '||') AS photo_urls,
            COALESCE(
              jsonb_agg(
                DISTINCT jsonb_build_object(
                  'product_id', p.product_id,
                  'nama_produk', p.nama_produk,
                  'jenis_produk', p.jenis_produk,
                  'deskripsi', p.deskripsi,
                  'status_aktif', p.status_aktif,
                  'berat_volume', p.berat_volume,
                  'harga', dp.harga,
                  'stok', dp.stok
                )
              ) FILTER (WHERE p.product_id IS NOT NULL),
              '[]'::jsonb
            ) AS products
          FROM 
            depots d
          LEFT JOIN 
            depot_photos photos ON d.id_depots = photos.id_depot
          LEFT JOIN 
            depot_product dp ON d.id_depots = dp.id_depots
          LEFT JOIN 
            product p ON dp.product_id = p.product_id
          GROUP BY 
            d.id_depots, d.nama_depots, d.alamat_depots, d.jam_operasional, 
            d.nomor_telepon, d.delivery, d.metode_pembayaran, d.jenis_depot, 
            d.info_ongkir, d.geom
        ) AS row
      ) AS features;
    `;

    const { rows } = await db.query(query);
    
    // Mengirim hasil GeoJSON ke client
    res.json(rows[0].geojson);

  } catch (error) {
    console.error('Error executing query', error.stack);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// API Endpoint untuk mengambil daftar produk
app.get('/api/products', async (req, res) => {
  try {
    const query = `
      SELECT 
        product_id,
        nama_produk,
        jenis_produk,
        deskripsi,
        status_aktif,
        berat_volume
      FROM product
      ORDER BY nama_produk;
    `;

    const { rows } = await db.query(query);
    res.json(rows);

  } catch (error) {
    console.error('Error executing query', error.stack);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// API Endpoint untuk mengambil produk berdasarkan depot
app.get('/api/depots/:id/products', async (req, res) => {
  try {
    const depotId = req.params.id;
    const query = `
        SELECT 
          p.product_id,
          p.nama_produk,
          p.jenis_produk,
          p.deskripsi,
          p.status_aktif,
          p.berat_volume,
          dp.harga,
          dp.stok
        FROM depot_product dp
        JOIN product p ON dp.product_id = p.product_id
        WHERE dp.id_depots = $1
        ORDER BY p.nama_produk;
    `;

    const { rows } = await db.query(query, [depotId]);
    res.json(rows);

  } catch (error) {
    console.error('Error executing query', error.stack);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Menjalankan server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server berjalan di port ${PORT}`);
});