import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { NotificationType } from "../lib/types.ts";

export interface INotification extends Document {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  link: string;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    id: { type: String, required: true, unique: true, trim: true },
    userId: { type: String, required: true, index: true, trim: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["permission", "course", "content", "system"],
      default: "system",
    },
    link: { type: String, default: "/" },
    isRead: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  {
    collection: "notifications",
    versionKey: false,
  },
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, isRead: 1 });

export const NotificationModel: Model<INotification> =
  (mongoose.models.Notification as Model<INotification> | undefined) ||
  mongoose.model<INotification>("Notification", NotificationSchema);

export default NotificationModel;
