import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { generatekhqr_api } from './api/generatekhqr.api';
import { checkpayment_api } from './api/checkpayment.api';

const POLLING_INTERVAL = 3000; // safer interval
const MAX_ATTEMPTS = 60; // ~3 minutes

const App = () => {
  const [userId, setUserId] = useState(6);
  const [amount, setAmount] = useState(0.1);

  const [orderId, setOrderId] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [countdown, setCountdown] = useState(null);
  const [attempts, setAttempts] = useState(0);

  const pollingRef = useRef(null);

  // ✅ Generate QR Code
  const generateQRCode = async () => {
    setLoading(true);
    setError(null);
    setPaymentStatus('idle');
    setAttempts(0);

    try {
      const response = await generatekhqr_api(userId, amount);

      if (!response.success) {
        throw new Error(response.message || 'Failed to generate QR code');
      }

      const data = response.data;

      // ✅ Validate response structure
      if (
        !data?.id ||
        !data?.qr_code ||
        !data?.qr_md5 ||
        !data?.qr_expiration
      ) {
        throw new Error('Invalid QR response from server');
      }

      setOrderId(data.id);
      setQrData(data);
      setPaymentStatus('pending');
    } catch (err) {
      setError(err.message);
      console.error('QR generation error:', err);
    } finally {
      setLoading(false);
    }
  };

  // ✅ Poll payment status with jitter
  const pollPayment = async () => {
    if (paymentStatus !== 'pending' || !qrData?.qr_md5) return;

    try {
      const response = await checkpayment_api(userId, qrData.qr_md5);

      if (response.success && response.data?.status === 'PAID') {
        setPaymentStatus('paid');
        return;
      } else {
        setAttempts((prev) => prev + 1);
      }
    } catch (err) {
      console.error('Polling error:', err);
      setError('Unable to verify payment right now.');
    }

    // Schedule next poll with jitter (2500-3500ms)
    const jitter = Math.random() * 1000 + 2500;
    pollingRef.current = setTimeout(pollPayment, jitter);
  };

  useEffect(() => {
    if (paymentStatus === 'pending' && qrData?.qr_md5 && !pollingRef.current) {
      pollPayment();
    } else if (paymentStatus !== 'pending') {
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }
    }

    return () => {
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [paymentStatus, qrData?.qr_md5, userId]);

  // ✅ Stop polling after max attempts
  useEffect(() => {
    if (attempts > MAX_ATTEMPTS) {
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }

      setError('Payment timeout. Please try again.');
      setPaymentStatus('idle');
      setQrData(null);
    }
  }, [attempts]);

  // ✅ Countdown timer
  useEffect(() => {
    if (!qrData?.qr_expiration || paymentStatus !== 'pending') return;

    const updateCountdown = () => {
      const now = Date.now();
      const expirationTime = new Date(qrData.qr_expiration).getTime();
      const remaining = expirationTime - now;

      if (remaining <= 0) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;

        setCountdown('00:00');
        setError('QR code has expired. Please generate a new one.');
        setPaymentStatus('idle');
        setQrData(null);
        setOrderId(null);
        return;
      }

      const minutes = Math.floor(remaining / 60000)
        .toString()
        .padStart(2, '0');
      const seconds = Math.floor((remaining % 60000) / 1000)
        .toString()
        .padStart(2, '0');

      setCountdown(`${minutes}:${seconds}`);
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);

    return () => clearInterval(timer);
  }, [qrData, paymentStatus]);

  // ✅ Reset
  const reset = () => {
    clearInterval(pollingRef.current);
    pollingRef.current = null;

    setOrderId(null);
    setQrData(null);
    setPaymentStatus('idle');
    setError(null);
    setCountdown(null);
    setAttempts(0);
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex justify-center items-center bg-gray-100 p-5">
      <div className="bg-white shadow-lg rounded-xl p-10 max-w-lg w-full">
        <h1 className="text-3xl font-bold text-center mb-8 text-gray-800">
          Bakong KHQR Payment
        </h1>

        {error && (
          <div
            className="bg-red-50 text-red-700 px-4 py-3 rounded-lg mb-4 text-center"
            aria-live="polite"
          >
            ⚠️ {error}
          </div>
        )}

        {/* IDLE */}
        {paymentStatus === 'idle' && (
          <div className="text-center">
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                User ID
              </label>
              <input
                type="number"
                value={userId}
                onChange={(e) => setUserId(Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500"
                min="1"
              />
            </div>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Amount (USD)
              </label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(parseFloat(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500"
                min="0.01"
                step="0.01"
              />
            </div>
            <button
              onClick={generateQRCode}
              disabled={loading}
              className="w-full py-4 text-base font-semibold text-white bg-green-500 rounded-lg hover:bg-green-600 disabled:bg-gray-400"
            >
              {loading ? 'Generating...' : 'Generate QR Code'}
            </button>
          </div>
        )}

        {/* PENDING */}
        {paymentStatus === 'pending' && qrData && (
          <div className="text-center">
            <div className="bg-gray-50 p-4 rounded-lg mb-5">
              <div className="flex justify-between mb-2">
                <span>Merchant:</span>
                <span>{qrData.merchant_name || 'N/A'}</span>
              </div>
              <div className="flex justify-between mb-2">
                <span>Amount:</span>
                <span>
                  ${qrData.amount} {qrData.currency}
                </span>
              </div>
              <div className="flex justify-between mb-2">
                <span>Order ID:</span>
                <span>#{qrData.id}</span>
              </div>
              <div className="flex justify-between">
                <span>Expires in:</span>
                <span className="text-orange-500 font-bold">
                  {countdown || 'Loading...'}
                </span>
              </div>
            </div>

            <div className="flex justify-center mb-5">
              <div className="border-2 border-gray-300 rounded-lg p-4">
                <QRCodeSVG value={qrData.qr_code} size={280} level="H" />
              </div>
            </div>

            <p className="text-sm text-gray-500 mb-4">
              ⏳ Checking payment... ({attempts})
            </p>

            <button
              onClick={reset}
              className="w-full py-3 text-white bg-gray-500 rounded-lg hover:bg-gray-600"
            >
              Cancel
            </button>
          </div>
        )}

        {/* SUCCESS */}
        {paymentStatus === 'paid' && (
          <div className="text-center py-5">
            <div className="text-6xl text-green-500 mb-4">✓</div>
            <h2 className="text-2xl font-bold text-green-500 mb-2">
              Payment Successful!
            </h2>

            <div className="bg-green-50 p-4 rounded-lg mb-5">
              <div className="flex justify-between mb-2">
                <span>Order ID:</span>
                <span>#{orderId}</span>
              </div>
              <div className="flex justify-between">
                <span>Amount Paid:</span>
                <span>
                  ${qrData?.amount} {qrData?.currency}
                </span>
              </div>
            </div>

            <button
              onClick={reset}
              className="w-full py-4 text-white bg-green-500 rounded-lg hover:bg-green-600"
            >
              Make Another Payment
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;