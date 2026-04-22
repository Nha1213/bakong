import http from "./http"

export const generatekhqr_api = async (id, amount) => {
    const response = await http.post(`/orders/${id}/generate_qrcode`, { amount });
    return response.data;
}