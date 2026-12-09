import mongoose from "mongoose";

export const connectDB = async () => {
  try {
    const con = await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected Successfully!!", con.connection.host);
    return con;
  } catch (err) {
    console.error("Connection error:", err);
    throw err;
  }
};

