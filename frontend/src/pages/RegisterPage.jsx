import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { registerUser } from '../store/slices/authSlice';

const RegisterPage = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error } = useSelector((state) => state.auth);

  const handleSubmit = (e) => {
    e.preventDefault();
    dispatch(registerUser({ name, email, password, phone }))
      .unwrap()
      .then((res) => {
        toast.success(`Welcome to Lumière, ${res.user.name}! ✨`);
        navigate('/profile');
      })
      .catch((err) => toast.error(err));
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20 flex items-center justify-center">
      <div className="w-full max-w-md bg-white p-8 sm:p-10 rounded-3xl border border-cream shadow-xl">
        <div className="text-center mb-8">
          <span className="font-serif text-3xl font-bold tracking-widest text-navy">LUMIÈRE</span>
          <p className="text-xs text-gray-500 mt-1">Create your VIP member account</p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-navy font-bold mb-1">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-4 py-3 border border-cream rounded-xl focus:outline-none focus:border-navy text-navy"
            />
          </div>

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
            <label className="block text-navy font-bold mb-1">Phone Number</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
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

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-lg"
          >
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-gray-500">
          Already a member?{' '}
          <Link to="/login" className="font-bold text-navy hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
