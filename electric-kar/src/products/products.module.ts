import { Module } from '@nestjs/common';
import { ProductImportController } from './import/product-import.controller';
import { ProductImportService } from './import/product-import.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductIndexService } from './search/product-index.service';
import { TypesenseService } from './search/typesense.service';

@Module({
  controllers: [ProductImportController, ProductsController],
  providers: [ProductsService, TypesenseService, ProductIndexService, ProductImportService],
  exports: [ProductsService],
})
export class ProductsModule {}
