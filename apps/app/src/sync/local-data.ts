import { createNativeLocalData, type LocalDataAdapters, type OpenDatabase } from '@shinka/sync';
import { deleteProviderSession } from '../auth/provider-storage';
import { cancelLockTimers } from '../lock/notification';
import { cancelAll } from '../notify/notifier';
import { forgetNotifySettings } from '../notify/settings';
import { clearToday } from '../widget/surface';
import { deleteDatabaseKey } from './database-key';
import { clearCache, deleteDatabaseFiles, deleteTempFiles } from './files';
import { rescueStore } from './rescue';
import { keyValueStore } from './storage';

/** Löschadapter für alles, was die App auf iOS und Android ablegt (ADR 0012). */
export function localDataAdapters(database: () => OpenDatabase | null): LocalDataAdapters {
  return createNativeLocalData({
    database,
    store: keyValueStore,
    native: {
      deleteDatabaseKey,
      deleteDatabaseFiles,
      clearCache,
      deleteTempFiles,
      deleteRescueBundle: () => rescueStore.remove(),
      deleteProviderSession,
      cancelNotifications: async () => {
        await cancelAll();
        await cancelLockTimers();
        forgetNotifySettings();
      },
      clearWidgets: async () => clearToday(),
    },
  });
}
