export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: PaginationMeta;
}

export const getSkip = ({ page, limit }: PaginationParams): number => {
  return (page - 1) * limit;
};

export const buildPaginationMeta = (total: number, params: PaginationParams): PaginationMeta => {
  const safeTotal = Math.max(0, total);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / params.limit);

  return {
    page: params.page,
    limit: params.limit,
    total: safeTotal,
    totalPages,
    hasNext: params.page < totalPages,
    hasPrev: params.page > 1 && totalPages > 0,
  };
};
