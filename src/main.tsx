import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CrashGuard } from './components/CrashGuard';
import { fakeRemote } from './store/fakeRemote';
import { loadPhotos } from './store/photos';
import { supabaseRemote } from './store/remote';
import { startSync } from './store/sync';
import './styles.css';

// Read directly, so the made-up market is left out of the real build.
const remote = import.meta.env.VITE_SUPABASE_URL
  ? supabaseRemote(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
  : fakeRemote();
void loadPhotos();
startSync(remote);

createRoot(document.getElementById('root')!).render(<StrictMode><CrashGuard><App remote={remote} /></CrashGuard></StrictMode>);
