import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICategory extends Document {
  id: string;
  name: string;
  normalizedName: string;
  companyCode: string;
  createdAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    id: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedName: { type: String, required: true, trim: true, lowercase: true },
    companyCode: {
      type: String,
      default: "ALL",
      trim: true,
      uppercase: true,
    },
    createdAt: { type: Date, default: Date.now },
  },
  {
    collection: "categories",
    versionKey: false,
  },
);

CategorySchema.index({ normalizedName: 1, companyCode: 1 }, { unique: true });

export const CategoryModel: Model<ICategory> =
  (mongoose.models.Category as Model<ICategory> | undefined) ||
  mongoose.model<ICategory>("Category", CategorySchema);

export default CategoryModel;
