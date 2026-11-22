import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateRentalDto } from './create-rental.dto';

@Injectable()
export class RentalsService {
  private readonly rentals = new Map<string, CreateRentalDto>();

  create(dto: CreateRentalDto): string {
    const id = String(this.rentals.size + 1);
    this.rentals.set(id, dto);
    return id;
  }

  get(id: string): CreateRentalDto {
    const rental = this.rentals.get(id);
    if (!rental) throw new NotFoundException(`rental ${id}`);
    return rental;
  }
}
