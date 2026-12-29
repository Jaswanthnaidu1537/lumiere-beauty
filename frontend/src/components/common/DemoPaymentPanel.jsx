import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { FiCheckCircle, FiXCircle, FiSlash, FiAlertCircle } from 'react-icons/fi';
import { paymentAPI } from '../../services/api';

const DemoPaymentPanel = ({ order, onComplete }) => {
  const [processing, setProcessing] = useState('');

  if (!order) return null;

  const handleAction = async (outcome) => {
    setProcessing(outcome);
    try {
      const { data } = await paymentAPI.completeMock(order._id, outcome);
      if (outcome === 'success') {
        toast.success(`Demo payment succeeded — Order #${order.orderNumber} confirmed!`);
      } else if (outcome === 'failure') {
        toast.error(`Demo payment failed — Order #${order.orderNumber} cancelled.`);
      } else {
        toast('Demo payment cancelled — stock restored.');
      }
      if (onComplete) onComplete(data.order, outcome);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not process demo payment');
    } finally {
      setProcessing('');
    }
  };

  return (
    <div className="bg-white rounded-3xl border-2 border-gold/60 shadow-xl p-6 sm:p-8 space-y-5">
      <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900">
        <FiAlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-600" />
        <div>
          <p className="text-xs font-bold uppercase tracking-wider">
            Demo payment, no real money
          </p>
          <p className="text-[11px] text-amber-800 mt-0.5">
            This mock payment flow is only for development testing and is automatically disabled in production. It will be replaced by Razorpay TEST mode once keys are ready.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-cream">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
            Order #{order.orderNumber}
          </span>
          <h3 className="font-serif text-2xl font-bold text-navy">
            Complete Demo Payment
          </h3>
        </div>
        <div className="text-left sm:text-right">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
            Server-Calculated Total
          </span>
          <span className="font-serif text-3xl font-bold text-navy">
            ₹{Number(order.pricing?.total || 0).toFixed(2)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-bold">
        <button
          type="button"
          disabled={Boolean(processing)}
          onClick={() => handleAction('success')}
          className="py-3.5 px-4 bg-green-600 text-white rounded-full hover:bg-green-700 transition flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <FiCheckCircle className="w-4 h-4" />
          {processing === 'success' ? 'Processing...' : 'Simulate success'}
        </button>

        <button
          type="button"
          disabled={Boolean(processing)}
          onClick={() => handleAction('failure')}
          className="py-3.5 px-4 bg-red-50 text-red-700 border border-red-200 rounded-full hover:bg-red-600 hover:text-white transition flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <FiXCircle className="w-4 h-4" />
          {processing === 'failure' ? 'Processing...' : 'Simulate failure'}
        </button>

        <button
          type="button"
          disabled={Boolean(processing)}
          onClick={() => handleAction('cancel')}
          className="py-3.5 px-4 bg-cream/70 text-navy border border-cream rounded-full hover:bg-cream transition flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <FiSlash className="w-4 h-4" />
          {processing === 'cancel' ? 'Cancelling...' : 'Cancel'}
        </button>
      </div>
    </div>
  );
};

export default DemoPaymentPanel;
