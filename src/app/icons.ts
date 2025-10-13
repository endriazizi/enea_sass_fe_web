// src/app/icons.ts
// Registra le icone che usiamo nel menu (riduce sorprese e 404 a runtime).
import { addIcons } from 'ionicons';
import { home, list, addCircle } from 'ionicons/icons';

export function registerAppIcons() {
  // 🔧 Mappa nome → SVG
  addIcons({
    home,
    list,
    'add-circle': addCircle,
  });
}
