import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { ANSWER_TOLERANCES, type AnswerTolerance } from "@/lib/constants";

export interface IVerificationQuestionStored {
  questionId: string;
  prompt: string;
  answerHash: string;
  answerKeyVersion: string;
  answerIv: string;
  answerAuthTag: string;
  answerCiphertext: string;
  tolerance: AnswerTolerance;
}

export interface IItemPrivateDetails extends Document {
  itemId: Types.ObjectId;
  keyVersion: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  verificationQuestions: IVerificationQuestionStored[];
  createdAt: Date;
  updatedAt: Date;
}

const verificationQuestionSchema = new Schema<IVerificationQuestionStored>(
  {
    questionId: { type: String, required: true },
    prompt: { type: String, required: true, maxlength: 300 },
    answerHash: { type: String, required: true },
    answerKeyVersion: { type: String, required: true },
    answerIv: { type: String, required: true },
    answerAuthTag: { type: String, required: true },
    answerCiphertext: { type: String, required: true },
    tolerance: { type: String, enum: ANSWER_TOLERANCES, default: "FUZZY", required: true },
  },
  { _id: false },
);

const itemPrivateDetailsSchema = new Schema<IItemPrivateDetails>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, unique: true },
    keyVersion: { type: String, required: true },
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
    ciphertext: { type: String, required: true },
    verificationQuestions: { type: [verificationQuestionSchema], default: [] },
  },
  { timestamps: true },
);

export const ItemPrivateDetailsModel: Model<IItemPrivateDetails> =
  mongoose.models.ItemPrivateDetails ||
  mongoose.model<IItemPrivateDetails>("ItemPrivateDetails", itemPrivateDetailsSchema);
