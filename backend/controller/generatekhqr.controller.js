import db from "../model/index.js";
import { BakongKHQR, khqrData, IndividualInfo } from "bakong-khqr";

export const generatekhqr = async (req, res) => {
  const { id } = req.params;
  const { amount } = req.body;

  if (!amount || amount <= 0) {
    return res.status(400).json({
      success: false,
      message: "Valid amount is required"
    });
  }

  try {
    if (!process.env.BAKONG_ACCOUNT_USERNAME || !process.env.BAKONG_ACCOUNT_NAME) {
      throw new Error("Bakong account configuration is missing");
    }

    let user = await db.User.findByPk(id);

    if (!user) {
      user = await db.User.create({ id });
    }

    const order = await db.Order.create({
      userId: user.id,
      amount: parseFloat(amount),
      status: "pending",
      currency: "USD",
      payment_method: "khqr",
      paid: false,
    });

    const expirationTimestamp = Date.now() + 5 * 60 * 1000;

    const optionalData = {
      currency: khqrData.currency.usd,
      amount: Number(order.amount),
      expirationTimestamp,
    };

    const individualInfo = new IndividualInfo(
      process.env.BAKONG_ACCOUNT_USERNAME,
      khqrData.currency.usd,
      process.env.BAKONG_ACCOUNT_NAME,
      "PHNOM PENH",
      optionalData
    );

    const khqr = new BakongKHQR();
    const qrData = khqr.generateIndividual(individualInfo);

    if (!qrData?.data?.qr) {
      throw new Error("KHQR generation failed");
    }

    await order.update({
      qr_code: qrData.data.qr,
      qr_md5: qrData.data.md5,
      qr_expiration: expirationTimestamp,
    });

    return res.status(201).json({
      success: true,
      message: "KHQR generated successfully",
      data: {
        merchant_name: process.env.BAKONG_ACCOUNT_NAME,
        id: order.id,
        qr_code: order.qr_code,
        qr_md5: order.qr_md5,
        amount: order.amount,
        currency: order.currency,
        qr_expiration: new Date(order.qr_expiration).toISOString(),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to generate KHQR",
      error: error.message,
    });
  }
};
