import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Rol } from '../../generated/prisma/client';
import { ProductImportService } from './product-import.service';
import { plantillaCsv, plantillaXlsx } from './workbook';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@ApiTags('products')
@ApiBearerAuth()
@Roles(Rol.ADMIN, Rol.SUPER)
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('products/import')
export class ProductImportController {
  constructor(private readonly importService: ProductImportService) {}

  @Get('plantilla')
  @ApiOperation({ summary: 'Descargar la plantilla de importación (?formato=xlsx|csv)' })
  async plantilla(@Query('formato') formato: string | undefined, @Res() res: Response) {
    if (formato === 'csv') {
      res
        .set({
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="plantilla-productos.csv"',
        })
        .send(plantillaCsv());
      return;
    }
    res
      .set({
        'Content-Type': XLSX,
        'Content-Disposition': 'attachment; filename="plantilla-productos.xlsx"',
      })
      .send(await plantillaXlsx());
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Importar productos desde .xlsx o .csv. Sin ?confirmar=true solo devuelve la vista previa.',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    }),
  )
  importar(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query('confirmar') confirmar: string | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('No se recibió ningún archivo');
    }
    return this.importService.importar(file, confirmar === 'true');
  }
}
