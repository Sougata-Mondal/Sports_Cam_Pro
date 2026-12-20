import React, { useState } from 'react';
import { Download, Eye, EyeOff, Lock, LogIn, ShieldAlert } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';

interface LoginPageProps {
  onLoginSuccess: (username: string) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { canInstall, promptInstall } = usePwaInstall();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: username.trim(), password })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Invalid username or password');
        return;
      }
      onLoginSuccess(data.username || username.trim());
    } catch {
      setError('Unable to reach server. Make sure the backend server is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <img src="/logo.png" alt="Bajrang Pro Cam Logo" className="login-logo-img" />
          <h1>BAJRANG PRO CAM</h1>
          <p>Live Cricket Broadcast • Authorized Sign In</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {error && (
            <div className="login-error">
              <ShieldAlert size={15} />
              <span>{error}</span>
            </div>
          )}

          <label className="field">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              autoFocus
            />
          </label>

          <label className="field">
            <span>Password</span>
            <div className="password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
              />
              <button
                type="button"
                className="password-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>

          <button type="submit" className="btn btn-primary btn-login" disabled={loading}>
            <LogIn size={16} />
            {loading ? 'Signing In...' : 'Sign In to Studio'}
          </button>
        </form>

        {canInstall && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => promptInstall()}
          >
            <Download size={14} /> Install Android App
          </button>
        )}

        <div className="login-footer">
          <Lock size={12} /> Private Broadcast Studio • Authorized Access Only
        </div>
      </div>
    </div>
  );
};
