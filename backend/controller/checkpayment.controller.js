import db from "../model/index.js";
import axios from "axios";

export const checkpayment = async (req, res) => {
  const { id } = req.params;
  const { qr_md5 } = req.body;

  try {
    if (!qr_md5) {
      return res.status(400).json({
        success: false,
        message: "qr_md5 is required",
      });
    }

    if (!process.env.BAKONG_PROD_BASE_API_URL || !process.env.BAKONG_ACCESS_TOKEN) {
      return res.status(400).json({
        success: false,
        message: "Missing required environment variables: BAKONG_PROD_BASE_API_URL or BAKONG_ACCESS_TOKEN",
      });
    }

    const user = await db.User.findByPk(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const order = await db.Order.findOne({
      where: {
        userId: user.id,
        qr_md5,
      },
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found for this QR code",
      });
    }

    if (order.paid && order.status === "paid") {
      return res.status(200).json({
        success: true,
        message: "Payment already confirmed",
        data: {
          id: order.id,
          bakongHash: order.bakongHash,
          paid_at: order.paid_at,
        },
      });
    }

    const expirationTime = order.qr_expiration
      ? new Date(order.qr_expiration).getTime()
      : null;

    if (expirationTime && Date.now() > expirationTime) {
      return res.status(400).json({
        success: false,
        message: "QR code has expired",
      });
    }

    const baseUrl = process.env.BAKONG_PROD_BASE_API_URL.replace(/\/$/, "");
    const checkUrl = baseUrl.endsWith("/v1")
      ? `${baseUrl}/check_transaction_by_md5`
      : `${baseUrl}/v1/check_transaction_by_md5`;

    const response = await axios.post(
      checkUrl,
      { md5: order.qr_md5 },
      {
        headers: {
          Authorization: `Bearer ${process.env.BAKONG_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
      }
    );

    const bakongData = response.data;

    if (bakongData.responseCode !== 0 || !bakongData.data?.hash) {
      return res.status(404).json({
        success: false,
        message: bakongData.responseMessage || "Payment not found",
      });
    }

    const paidAt = bakongData.data.acknowledgedDateMs
      ? new Date(bakongData.data.acknowledgedDateMs)
      : new Date();

    await order.update({
      bakongHash: bakongData.data.hash,
      fromAccountId: bakongData.data.fromAccountId,
      toAccountId: bakongData.data.toAccountId,
      currency: bakongData.data.currency,
      amount: bakongData.data.amount,
      description: bakongData.data.description,
      paid: true,
      paid_at: paidAt,
      status: "paid",
      transaction_id: bakongData.data.hash,
    });

    return res.status(200).json({
      success: true,
      message: "Payment confirmed",
      data: {
        id: order.id,
        bakongHash: bakongData.data.hash,
        paid_at: paidAt.toISOString(),
      },
    });
  } catch (error) {
    console.log("payment error:", error.response?.data || error.message);

    return res.status(error.response?.status || 500).json({
      success: false,
      message: error.response?.data?.responseMessage || error.message,
    });
  }
};
