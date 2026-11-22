import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CreateRentalDto } from './create-rental.dto';
import { RentalsService } from './rentals.service';

@Controller('rentals')
export class RentalsController {
  constructor(private readonly rentals: RentalsService) {}

  @Post()
  create(@Body() dto: CreateRentalDto): string {
    return this.rentals.create(dto);
  }

  @Get(':id')
  get(@Param('id') id: string): CreateRentalDto {
    return this.rentals.get(id);
  }
}
