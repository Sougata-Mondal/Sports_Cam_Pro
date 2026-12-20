import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldAlert,
  Smartphone,
  Video
} from 'lucide-react';

export type AuthRole = 'admin' | 'scorer';

interface LoginPageProps {
  onLoginSuccess: (username: string, role: AuthRole) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [selectedMode, setSelectedMode] = useState<'studio' | 'scorer' | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseMode = (mode: 'studio' | 'scorer') => {
    setSelectedMode(mode);
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMode) return;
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
        body: JSON.stringify({
          username: username.trim(),
          password,
          mode: selectedMode
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Invalid username or password');
        return;
      }
      const role: AuthRole = data.role === 'scorer' ? 'scorer' : 'admin';
      onLoginSuccess(data.username || username.trim(), role);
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
          <p>
            {selectedMode === 'studio'
              ? 'Main Website Login • Full Studio Access'
              : selectedMode === 'scorer'
              ? 'Remote Scorer Login • Scoring Only'
              : 'Choose How You Want to Sign In'}
          </p>
        </div>

        {!selectedMode ? (
          <div className="login-mode-list">
            <button
              type="button"
              className="login-mode-btn"
              onClick={() => chooseMode('studio')}
            >
              <div className="login-mode-icon">
                <Video size={20} />
              </div>
              <div className="login-mode-copy">
                <strong>Main Website (Full Studio)</strong>
                <span>Live camera broadcast, tournaments, scoring &amp; all controls</span>
              </div>
              <ChevronRight size={18} className="login-mode-arrow" />
            </button>

            <button
              type="button"
              className="login-mode-btn login-mode-btn-scorer"
              onClick={() => chooseMode('scorer')}
            >
              <div className="login-mode-icon">
                <Smartphone size={20} />
              </div>
              <div className="login-mode-copy">
                <strong>Remote Scorer Only</strong>
                <span>Sign in &amp; enter Room ID to control live scoring from 2nd device</span>
              </div>
              <ChevronRight size={18} className="login-mode-arrow" />
            </button>
          </div>
        ) : (
          <form className="login-form" onSubmit={handleSubmit}>
            <button
              type="button"
              className="btn btn-ghost btn-xs login-back-btn"
              onClick={() => setSelectedMode(null)}
            >
              <ArrowLeft size={13} /> Change Login Type
            </button>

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
                placeholder={
                  selectedMode === 'scorer' ? 'Enter scorer username' : 'Enter studio username'
                }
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
              {loading
                ? 'Signing In...'
                : selectedMode === 'scorer'
                ? 'Sign In to Remote Scorer'
                : 'Sign In to Main Studio'}
            </button>
          </form>
        )}

        <div className="login-footer">
          <Lock size={12} /> Private Broadcast Studio • Authorized Access Only
        </div>
      </div>
    </div>
  );
};
