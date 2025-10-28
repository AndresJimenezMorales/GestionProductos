// -------------------------------
// server.js - API con Supabase
// -------------------------------
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';

// Crear app
const app = express();
app.use(cors());
app.use(express.json());

// Configuración Supabase (usa tus variables del panel)
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

app.get('/', (req, res) => res.type('text').send('API OK con Supabase ✅'));

// -----------------------------------------------------------------------------
// 🔹 ENDPOINTS DE PRODUCTOS
// -----------------------------------------------------------------------------

// Obtener todos los productos
app.get('/api/products', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('productos')
      .select('*')
      .order('nombre', { ascending: true });

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Endpoint para BuilderBot: devuelve el catálogo ya formateado como texto
// Endpoint especial para BuilderBot (devuelve JSON)
app.get('/api/products/forbot', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('productos')
      .select('nombre, precio, stock')
      .order('nombre', { ascending: true });

    if (error) throw error;
    res.json(data); // 👈 IMPORTANTE: JSON plano, no string
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});



// Crear o actualizar producto (upsert)
app.post('/api/products', async (req, res) => {
  try {
    const { sku, nombre, precio, stock } = req.body || {};
    if (!sku || !nombre)
      return res.status(400).json({ error: 'sku y nombre son obligatorios' });

    const { error } = await supabase.from('productos').upsert([
      {
        sku,
        nombre,
        precio: Number(precio || 0),
        stock: Number(stock || 0),
      },
    ]);

    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Actualizar parcialmente un producto
app.patch('/api/products/:sku', async (req, res) => {
  try {
    const { sku } = req.params;
    const { nombre, precio, stock } = req.body || {};

    const updateData = {};
    if (nombre !== undefined) updateData.nombre = nombre;
    if (precio !== undefined) updateData.precio = Number(precio || 0);
    if (stock !== undefined) updateData.stock = Number(stock || 0);

    const { error } = await supabase
      .from('productos')
      .update(updateData)
      .eq('sku', sku);

    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Eliminar producto
app.delete('/api/products/:sku', async (req, res) => {
  try {
    const { sku } = req.params;
    const { error } = await supabase.from('productos').delete().eq('sku', sku);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -----------------------------------------------------------------------------
// 🔹 ENDPOINTS DE VENTAS
// -----------------------------------------------------------------------------

// Crear una venta (y descontar stock)
app.post('/api/sales', async (req, res) => {
  try {
    // Aceptar tanto "lines" como "productos" por compatibilidad
    const { lines = [], productos = [], date, subtotal = 0, tax = 0, total = 0 } = req.body || {};
    const items = Array.isArray(lines) && lines.length ? lines : productos;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No hay productos en la venta' });
    }

    // 🔹 Validar stock
    for (const item of items) {
      const { data: prod, error: errP } = await supabase
        .from('productos')
        .select('id, stock')
        .eq('sku', item.sku)
        .single();

      if (errP) throw errP;
      if (!prod || prod.stock < item.qty) {
        throw new Error(`Stock insuficiente para ${item.sku}`);
      }

      item.producto_id = prod.id;
    }

    // 🔹 Registrar la venta principal
    const { data: venta, error: ventaErr } = await supabase
      .from('ventas')
      .insert([
        {
          fecha: date || new Date().toISOString(),
          subtotal: Number(subtotal),
          iva: Number(tax),
          total: Number(total),
        },
      ])
      .select()
      .single();

    if (ventaErr) throw ventaErr;

    // 🔹 Insertar detalles + descontar stock
    for (const item of items) {
      const detalle = {
        venta_id: venta.id,
        producto_id: item.producto_id,
        cantidad: item.qty,
        precio: item.price,
        total: item.qty * item.price,
      };

      const { error: detErr } = await supabase.from('detalle_venta').insert([detalle]);
      if (detErr) throw detErr;

      // RPC para actualizar stock
      const { error: stockError } = await supabase.rpc('descontar_stock', {
        p_sku: item.sku,
        p_qty: item.qty,
      });
      if (stockError) throw stockError;
    }

    // 🔹 Responder con el ID de la venta
    res.json({ ok: true, id: venta.id });
  } catch (err) {
    console.error('Error en /api/sales:', err.message);
    res.status(400).json({ error: err.message });
  }
});


// Obtener todas las ventas con detalles
app.get('/api/ventas', async (req, res) => {
  try {
    const { data: ventas, error } = await supabase
      .from('ventas')
      .select('*')
      .order('fecha', { ascending: false });

    if (error) throw error;

    const ventasConDetalles = [];

    for (const venta of ventas) {
      const { data: detalles } = await supabase
        .from('detalle_venta')
        .select('cantidad, precio, total, productos(nombre, sku)')
        .eq('venta_id', venta.id);

      venta.lines = (detalles || []).map((d) => ({
        name: d.productos?.nombre,
        sku: d.productos?.sku,
        price: Number(d.precio),
        qty: d.cantidad,
      }));

      ventasConDetalles.push(venta);
    }

    res.json(ventasConDetalles);
  } catch (err) {
    console.error('Error al obtener ventas:', err);
    res.status(500).json({ error: err.message });
  }
});

// Obtener detalle de una venta específica
app.get('/api/detalle_venta/:venta_id', async (req, res) => {
  try {
    const { venta_id } = req.params;
    const { data, error } = await supabase
      .from('detalle_venta')
      .select('*, productos(nombre, sku)')
      .eq('venta_id', venta_id);

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -----------------------------------------------------------------------------
// 🔹 SERVIDOR
// -----------------------------------------------------------------------------

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`✅ API corriendo en http://localhost:${port}`));
