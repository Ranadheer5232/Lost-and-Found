import { CategoryModel, CampusLocationModel, type ICategory, type ICampusLocation } from "@/server/models";
import type {
  CreateCategoryInput,
  CreateLocationInput,
  UpdateCategoryInput,
  UpdateLocationInput,
} from "@/server/validators/taxonomy";

export const taxonomyRepository = {
  async listCategories(activeOnly = true): Promise<ICategory[]> {
    const filter = activeOnly ? { active: true } : {};
    return CategoryModel.find(filter).sort({ name: 1 });
  },

  async findCategoryById(id: string): Promise<ICategory | null> {
    return CategoryModel.findById(id);
  },

  async createCategory(input: CreateCategoryInput): Promise<ICategory> {
    return CategoryModel.create(input);
  },

  async updateCategory(id: string, input: UpdateCategoryInput): Promise<ICategory | null> {
    return CategoryModel.findByIdAndUpdate(id, { $set: input }, { new: true });
  },

  async deleteCategory(id: string): Promise<boolean> {
    const res = await CategoryModel.findByIdAndDelete(id);
    return Boolean(res);
  },

  async listLocations(activeOnly = true): Promise<ICampusLocation[]> {
    const filter = activeOnly ? { active: true } : {};
    return CampusLocationModel.find(filter).sort({ zone: 1, building: 1, name: 1 });
  },

  async findLocationById(id: string): Promise<ICampusLocation | null> {
    return CampusLocationModel.findById(id);
  },

  async createLocation(input: CreateLocationInput): Promise<ICampusLocation> {
    return CampusLocationModel.create(input);
  },

  async updateLocation(id: string, input: UpdateLocationInput): Promise<ICampusLocation | null> {
    return CampusLocationModel.findByIdAndUpdate(id, { $set: input }, { new: true });
  },

  async deleteLocation(id: string): Promise<boolean> {
    const res = await CampusLocationModel.findByIdAndDelete(id);
    return Boolean(res);
  },
};
