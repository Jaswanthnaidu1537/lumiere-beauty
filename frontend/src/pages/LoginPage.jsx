import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { loginUser } from '../store/slices/authSlice';

const LoginPage = () => {
  const [email, setEmail] = useState('customer@beauty.com');
  const [password, setPassword] = useState('Customer@2025!');

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error } = useSelector((state) => state.auth);

  const handleSubmit = (e) => {
    e.preventDefault();
    dispatch(loginUser({ email, password }))
      .unwrap()
      .then((res) => {
        toast.success(`Welcome back, ${res.user.name}! ✨`);
        if (['admin', 'superadmin'].includes(res.user.role)) {
          navigate('/admin/dashboard');
        } else {
          navigate('/profile');
        }
      })
      .catch((err) => toast.error(err));
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20 flex items-center justify-center">
      <div className="w-full max-w-md bg-white p-8 sm:p-10 rounded-3xl border border-cream shadow-xl">
        <div className="text-center mb-8">
          <span className="font-serif text-3xl font-bold tracking-widest text-navy">LUMIÈRE</span>
          <p className="text-xs text-gray-500 mt-1">Sign in to your beauty account</p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-navy font-bold mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 border border-cream rounded-xl focus:outline-none focus:border-navy text-navy"
            />
          </div>

          <div>
            <label className="block text-navy font-bold mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-3 border border-cream rounded-xl focus:outline-none focus:border-navy text-navy"
            />
          </div>

          <div className="bg-cream/40 p-3 rounded-xl border border-cream text-[11px] text-navy space-y-1">
            <p className="font-bold">Demo Quick-Fill Accounts:</p>
            <p className="cursor-pointer hover:underline" onClick={() => { setEmail('customer@beauty.com'); setPassword('Customer@2025!'); }}>
              • Customer: <strong>customer@beauty.com</strong> / Customer@2025!
            </p>
            <p className="cursor-pointer hover:underline" onClick={() => { setEmail('admin@beauty.com'); setPassword('Admin@2025!'); }}>
              • Admin: <strong>admin@beauty.com</strong> / Admin@2025!
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-navy text-cream font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-lg"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-gray-500">
          Don't have an account?{' '}
          <Link to="/register" className="font-bold text-rose-dark hover:underline">
            Register now
          </Link>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
