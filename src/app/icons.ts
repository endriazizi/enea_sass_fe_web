// src/app/icons.ts
// Registra le icone che usiamo nel menu (riduce sorprese e 404 a runtime).
import { addIcons } from 'ionicons';
import { home, list, addCircle, removeCircle } from 'ionicons/icons';

export function registerAppIcons() {
  // 🔧 Mappa nome → SVG
  addIcons({
    home,
    list,
    'add-circle': addCircle,
    'remove-circle': removeCircle
  });
}


// addIcons({ 'add-circle': addCircle, 'remove-circle': removeCircle });