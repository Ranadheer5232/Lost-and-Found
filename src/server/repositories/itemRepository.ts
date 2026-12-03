import {
  ItemModel,
  ItemPrivateDetailsModel,
  type IItem,
  type IItemPrivateDetails,
  type IVerificationQuestionStored,
} from "@/server/models";
import type { ItemStatus, ItemType } from "@/lib/constants";

export const itemRepository = {
  async createItem(data: {
    type: ItemType;
    status: ItemStatus;
    title: string;
    description: string;
    redactedDescription: string;
    categoryId: string;
    locationId: string | null;
    customLocation?: string;
    generalArea: string;
    occurredAt: Date;
    reportedById: string;
    images: IItem["images"];
    attributes: IItem["attributes"];
    qrCodeToken: string;
    embedding?: number[];
  }): Promise<IItem> {
    return ItemModel.create(data);
  },

  async createPrivateDetails(data: {
    itemId: string;
    keyVersion: string;
    iv: string;
    authTag: string;
    ciphertext: string;
    verificationQuestions: IVerificationQuestionStored[];
  }): Promise<IItemPrivateDetails> {
    return ItemPrivateDetailsModel.create(data);
  },

  async findById(id: string): Promise<IItem | null> {
    return ItemModel.findById(id);
  },

  async findPrivateDetailsByItemId(itemId: string): Promise<IItemPrivateDetails | null> {
    return ItemPrivateDetailsModel.findOne({ itemId });
  },

  async findByReporter(userId: string): Promise<IItem[]> {
    return ItemModel.find({ reportedById: userId }).sort({ createdAt: -1 });
  },

  async findByQrToken(qrCodeToken: string): Promise<IItem | null> {
    return ItemModel.findOne({ qrCodeToken });
  },

  async listItems(filter: Record<string, unknown>, limit = 20, cursor?: string): Promise<IItem[]> {
    const query = { ...filter };
    if (cursor) {
      query._id = { $lt: cursor };
    }
    return ItemModel.find(query).sort({ _id: -1 }).limit(limit);
  },
};
