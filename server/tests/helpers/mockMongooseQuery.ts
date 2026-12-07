export interface MockMongooseQuery<T> {
  select: jest.Mock
  sort: jest.Mock
  lean: jest.Mock<Promise<T>, []>
  then: Promise<T>['then']
}

/**
 * Creates a chainable, awaitable Mongoose query mock supporting `.select()`, `.sort()`, and `.lean()`.
 */
export function createMongooseQueryMock<T>(result: T): MockMongooseQuery<T> {
  const query: MockMongooseQuery<T> = {
    select: jest.fn(),
    sort: jest.fn(),
    lean: jest.fn().mockResolvedValue(result),
    then: (onFulfilled, onRejected) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  }

  query.select.mockReturnValue(query)
  query.sort.mockReturnValue(query)

  return query
}
