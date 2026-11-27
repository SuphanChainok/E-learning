import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IUser extends Document {
  id: string;
  empId?: string;
  employeeId?: string;
  name: string;
  email: string;
  password?: string;
  isPasswordSet: boolean;
  setupPasswordToken?: string | null;
  setupPasswordExpires?: Date | null;
  resetToken?: string | null;
  resetTokenExpiry?: Date | null;
  role: string;
  company?: string;
  companyId?: string;
  allowedCompanies: string[];
  assignedCourses?: string[];
  permissions: string[];
  azureId?: string;
  displayName?: string;
  userPrincipalName?: string;
  jobTitle?: string | null;
  department?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    id: { type: String, required: true, unique: true, trim: true },
    empId: { type: String, trim: true },
    employeeId: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: { type: String, default: undefined },
    isPasswordSet: { type: Boolean, default: false },
    setupPasswordToken: { type: String, default: null },
    setupPasswordExpires: { type: Date, default: null },
    resetToken: { type: String, default: null },
    resetTokenExpiry: { type: Date, default: null },
    role: { type: String, default: "employee" },
    company: { type: String, trim: true },
    companyId: { type: String, trim: true },
    allowedCompanies: { type: [String], default: [] },
    assignedCourses: [{ type: String }],
    permissions: {
      type: [String],
      default: ["dashboard", "catalog", "my_learning", "certificates"],
    },
    azureId: { type: String, sparse: true },
    displayName: { type: String },
    userPrincipalName: { type: String, lowercase: true, trim: true },
    jobTitle: { type: String, default: null },
    department: { type: String, default: null },
  },
  {
    collection: "users",
    timestamps: true,
    versionKey: false,
  },
);

UserSchema.index({ setupPasswordToken: 1 }, { sparse: true });
UserSchema.index({ resetToken: 1 }, { sparse: true });

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ||
  mongoose.model<IUser>("User", UserSchema);

export default UserModel;
