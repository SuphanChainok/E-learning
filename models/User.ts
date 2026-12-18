import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IUser extends Document {
  id: string;
  username?: string;
  empId?: string;
  employeeId?: string;
  name: string;
  email?: string;
  password?: string | null;
  isPasswordSet: boolean;
  isActive?: boolean;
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
  phone?: string | null;
  branch?: string | null;
  managerEmail?: string | null;
  adminNote?: string | null;
  lastEmailSentAt?: Date | null;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    id: { type: String, required: true, unique: true, trim: true },
    username: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
      default: undefined,
    },
    empId: { type: String, trim: true },
    employeeId: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: false,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
      default: undefined,
    },
    password: { type: String, default: undefined },
    isPasswordSet: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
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
    phone: { type: String, trim: true, default: null },
    branch: { type: String, trim: true, default: null },
    managerEmail: { type: String, trim: true, lowercase: true, default: null },
    adminNote: { type: String, default: null },
    lastEmailSentAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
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
