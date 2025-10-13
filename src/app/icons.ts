import { addIcons } from 'ionicons';
import { home, list, addCircle } from 'ionicons/icons';

let registered = false;
export function registerAppIcons() {
  if (registered) return;
  addIcons({ home, list, 'add-circle': addCircle });
  registered = true;
}
