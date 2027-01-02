import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Loading } from './components/ui/Status';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import Invite from './pages/Invite';
import Login from './pages/Login';
import TreePage from './pages/TreePage';

function NeedsLogin({ children }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <Loading text="لحظة" onRetry={() => window.location.reload()} />;
  return user ? children : <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
}

export default function App() {
  return (
    // Without transitions a tap opens the next screen at once, so an iPhone lets its search field have the keyboard.
    <BrowserRouter unstable_useTransitions={false}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login key="in" />} />
          <Route path="/register" element={<Login key="up" signUp />} />
          <Route path="/dashboard" element={<NeedsLogin><Dashboard /></NeedsLogin>} />
          <Route path="/tree/:slug" element={<TreePage />} />
          <Route path="/invite" element={<Invite />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
