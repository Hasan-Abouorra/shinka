import { rescueStoreIn } from '@shinka/sync';
import { keyValueStore } from './storage';

/** Im Browser im localStorage, wie die übrigen kleinen Werte; im MVP unverschlüsselt (E10). */
export const rescueStore = rescueStoreIn(keyValueStore);
