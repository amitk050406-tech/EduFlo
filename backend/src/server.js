import { app } from './app.js';
import { get } from './db.js';
import { seed } from './seed.js';

if (!get('SELECT 1 x FROM users LIMIT 1')) seed();
const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`EduFlo is running on http://localhost:${port}`));
